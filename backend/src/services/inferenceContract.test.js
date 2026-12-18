const test = require('node:test');
const assert = require('node:assert/strict');
const {validateInference} = require('./inferenceContract');
const ok = {label:0,probability:0.1,threshold:0.1261,confidence_pct:90};
test('valid normal and positive results',()=>{assert.equal(validateInference(ok),ok);assert.equal(validateInference({...ok,label:1,probability:0.8,confidence_pct:80}).label,1)});
test('missing result never defaults to normal',()=>{for(const v of [null,{}, {label:0}, {...ok, probability:undefined}])assert.throws(()=>validateInference(v),{code:'ML_INVALID_RESULT'})});
test('wrong types and ranges rejected',()=>{for(const v of [{...ok,label:'0'},{...ok,probability:NaN},{...ok,probability:1.1},{...ok,threshold:-1},{...ok,confidence_pct:Infinity}])assert.throws(()=>validateInference(v),{code:'ML_INVALID_RESULT'})});
test('inconsistent label or confidence rejected',()=>{for(const v of [{...ok,label:1},{...ok,confidence_pct:12}])assert.throws(()=>validateInference(v),{code:'ML_INVALID_RESULT'})});
test('rounding near threshold allowed',()=>assert.doesNotThrow(()=>validateInference({label:0,probability:0.1261,threshold:0.1261,confidence_pct:87.4})));
