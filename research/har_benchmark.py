"""Reproducible activity recognition on UCI HAR, separate from clinical inference."""
import argparse
import hashlib
import io
import json
import urllib.request
import zipfile
from pathlib import Path
import numpy as np
import sklearn
from sklearn.dummy import DummyClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import balanced_accuracy_score, f1_score, confusion_matrix, classification_report

URL = "https://archive.ics.uci.edu/static/public/240/human%2Bactivity%2Brecognition%2Busing%2Bsmartphones.zip"
LABELS = ["walking", "walking_upstairs", "walking_downstairs", "sitting", "standing", "laying"]
CHANNELS = [f"{kind}_{axis}" for kind in ("total_acc", "body_gyro") for axis in "xyz"]

def load_archive(raw):
    with zipfile.ZipFile(io.BytesIO(raw)) as outer:
        nested = [n for n in outer.namelist() if n.endswith("UCI HAR Dataset.zip")]
        data = outer.read(nested[0]) if nested else raw
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        def read(suffix):
            found = [n for n in z.namelist() if n.endswith("/"+suffix) or n == suffix]
            if len(found) != 1:
                raise ValueError(f"Expected one file: {suffix}")
            return np.loadtxt(io.BytesIO(z.read(found[0])))
        def split(name):
            x = np.stack([read(f"{name}/Inertial Signals/{c}_{name}.txt") for c in CHANNELS], axis=-1)
            y = read(f"{name}/y_{name}.txt").astype(int)
            groups = read(f"{name}/subject_{name}.txt").astype(int)
            if x.shape != (len(y),128,6) or len(groups)!=len(y) or not np.isfinite(x).all() or set(y)!=set(range(1,7)):
                raise ValueError("Unexpected dataset contract")
            return x,y,groups
        return split("train"),split("test")

def features(x):
    """Six summary statistics per channel. NaN marks a deliberately missing sample."""
    if x.ndim!=3 or x.shape[2]!=6 or np.isinf(x).any() or np.isnan(x).all(axis=1).any():
        raise ValueError("Invalid signal window")
    stats=[np.nanmean(x,axis=1),np.nanstd(x,axis=1),np.nanmin(x,axis=1),np.nanmax(x,axis=1),
           np.sqrt(np.nanmean(x*x,axis=1)),np.nanmax(x,axis=1)-np.nanmin(x,axis=1)]
    return np.concatenate(stats,axis=1)

def metrics(y,pred):
    return {"balanced_accuracy":float(balanced_accuracy_score(y,pred)),
            "macro_f1":float(f1_score(y,pred,average="macro",labels=range(1,7),zero_division=0)),
            "confusion_matrix":confusion_matrix(y,pred,labels=range(1,7)).tolist(),
            "per_class":classification_report(y,pred,labels=range(1,7),target_names=LABELS,output_dict=True,zero_division=0)}

def run(raw):
    (train,y_train,g_train),(test,y_test,g_test)=load_archive(raw)
    if set(g_train)&set(g_test): raise ValueError("Subject leakage")
    if (len(y_train),len(y_test),len(set(g_train)),len(set(g_test)))!=(7352,2947,21,9):
        raise ValueError("Unexpected official split")
    a,b=features(train),features(test)
    baseline=DummyClassifier(strategy="most_frequent").fit(a,y_train)
    model=make_pipeline(StandardScaler(),LogisticRegression(max_iter=2000,random_state=42)).fit(a,y_train)
    conditions={}
    for gap in (0,5,15,30):
        noisy=test.copy()
        if gap:
            start=64-gap//2
            noisy[:,start:start+gap,:]=np.nan
        conditions[str(gap*20)]={"missing_samples":gap,"coverage":(128-gap)/128,
                                  **metrics(y_test,model.predict(features(noisy)))}
    return {"dataset_doi":"10.24432/C54S4K","archive_sha256":hashlib.sha256(raw).hexdigest(),
            "numpy":np.__version__,"sklearn":sklearn.__version__,"labels":LABELS,
            "train_windows":len(y_train),"test_windows":len(y_test),
            "train_subjects":sorted(set(g_train.tolist())),"test_subjects":sorted(set(g_test.tolist())),
            "majority_baseline":metrics(y_test,baseline.predict(b)),"logistic_regression":conditions,
            "scope":"Six daily activities, not fall detection, Alzheimer's crisis prediction or clinical validation."}

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--archive",type=Path)
    p.add_argument("--output",type=Path,default=Path("har-results.json"))
    args=p.parse_args()
    if args.archive:
        raw=args.archive.read_bytes()
    else:
        with urllib.request.urlopen(URL,timeout=120) as response:
            raw=response.read(80*1024*1024+1)
    if len(raw)>80*1024*1024: raise ValueError("Archive exceeds size limit")
    result=run(raw)
    args.output.write_text(json.dumps(result,indent=2,allow_nan=False)+"\n")
    print(json.dumps({k:v["balanced_accuracy"] for k,v in result["logistic_regression"].items()}))

if __name__=="__main__":
    main()
