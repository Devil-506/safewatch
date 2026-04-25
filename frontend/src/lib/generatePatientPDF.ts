import jsPDF from "jspdf";
import "jspdf-autotable";

interface PatientReportData {
  patient: {
    name: string;
    age: number | null;
    condition_notes: string | null;
    emergency_contact_name: string | null;
    emergency_contact_phone: string | null;
    device_id: string | null;
    created_at: string;
  };
  stats: {
    footsteps: number;
    resting: number;
    falls: number;
    avgMag: number;
    maxMag: number;
    stdDev: number;
    totalReadings: number;
  };
  aiInsight: {
    classification?: string;
    risk_level?: string;
    observations?: string[];
    recommendations?: string[];
  } | null;
  alerts: Array<{
    severity: string;
    type: string;
    message: string;
    created_at: string;
  }>;
  generatedAt: string;
}

export function generatePatientPDF(data: PatientReportData) {
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = 20;

  // --- Header ---
  doc.setFontSize(22);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(60, 70, 130);
  doc.text("SafeWatch", 15, y);
  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(120, 120, 140);
  doc.text("Clinical Patient Report", 15, y + 7);
  doc.text(`Generated: ${new Date(data.generatedAt).toLocaleString()}`, 15, y + 12);

  // Line
  y += 18;
  doc.setDrawColor(60, 70, 130);
  doc.setLineWidth(0.5);
  doc.line(15, y, pageWidth - 15, y);
  y += 10;

  // --- Patient Info ---
  doc.setFontSize(14);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(30, 30, 50);
  doc.text("Patient Information", 15, y);
  y += 8;

  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(50, 50, 70);

  const infoRows = [
    ["Name", data.patient.name],
    ["Age", data.patient.age ? `${data.patient.age} years` : "N/A"],
    ["Device ID", data.patient.device_id || "Not assigned"],
    ["Emergency Contact", data.patient.emergency_contact_name || "Not set"],
    ["Phone", data.patient.emergency_contact_phone || "Not set"],
    ["Monitoring Since", new Date(data.patient.created_at).toLocaleDateString()],
  ];

  for (const [label, value] of infoRows) {
    doc.setFont("helvetica", "bold");
    doc.text(`${label}:`, 15, y);
    doc.setFont("helvetica", "normal");
    doc.text(value, 65, y);
    y += 6;
  }

  if (data.patient.condition_notes) {
    y += 2;
    doc.setFont("helvetica", "bold");
    doc.text("Health Notes:", 15, y);
    y += 5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    const lines = doc.splitTextToSize(data.patient.condition_notes, pageWidth - 30);
    doc.text(lines, 15, y);
    y += lines.length * 4.5 + 3;
  }

  // --- Sensor Stats ---
  y += 5;
  doc.setFontSize(14);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(30, 30, 50);
  doc.text("Sensor Analysis Summary", 15, y);
  y += 8;

  const riskLevel = data.stats.falls > 0 ? "HIGH" : data.stats.stdDev > 5 ? "MEDIUM" : "LOW";

  (doc as any).autoTable({
    startY: y,
    head: [["Metric", "Value"]],
    body: [
      ["Total Readings", data.stats.totalReadings.toLocaleString()],
      ["Steps Detected", data.stats.footsteps.toString()],
      ["Resting %", `${data.stats.resting}%`],
      ["Fall Events", data.stats.falls.toString()],
      ["Avg Magnitude", `${data.stats.avgMag.toFixed(2)} m/s²`],
      ["Max Magnitude", `${data.stats.maxMag.toFixed(2)} m/s²`],
      ["Std Deviation (σ)", data.stats.stdDev.toFixed(3)],
      ["Risk Level", riskLevel],
    ],
    theme: "striped",
    headStyles: { fillColor: [60, 70, 130], fontSize: 9 },
    bodyStyles: { fontSize: 9 },
    margin: { left: 15, right: 15 },
    columnStyles: { 0: { fontStyle: "bold", cellWidth: 50 } },
  });

  y = (doc as any).lastAutoTable.finalY + 10;

  // --- AI Assessment ---
  if (data.aiInsight) {
    if (y > 240) { doc.addPage(); y = 20; }

    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(30, 30, 50);
    doc.text("AI Clinical Assessment", 15, y);
    y += 8;

    doc.setFontSize(10);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(50, 50, 70);

    if (data.aiInsight.classification) {
      doc.setFont("helvetica", "bold");
      doc.text(`Classification: `, 15, y);
      doc.setFont("helvetica", "normal");
      doc.text(data.aiInsight.classification, 55, y);
      y += 6;
    }
    if (data.aiInsight.risk_level) {
      doc.setFont("helvetica", "bold");
      doc.text(`Risk Level: `, 15, y);
      const riskColor = data.aiInsight.risk_level === "high" || data.aiInsight.risk_level === "critical"
        ? [200, 50, 50] : data.aiInsight.risk_level === "medium" ? [200, 150, 50] : [50, 150, 80];
      doc.setTextColor(riskColor[0], riskColor[1], riskColor[2]);
      doc.text(data.aiInsight.risk_level.toUpperCase(), 55, y);
      doc.setTextColor(50, 50, 70);
      y += 8;
    }

    if (data.aiInsight.observations && data.aiInsight.observations.length > 0) {
      doc.setFont("helvetica", "bold");
      doc.text("Observations:", 15, y);
      y += 5;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      for (const obs of data.aiInsight.observations) {
        const obsLines = doc.splitTextToSize(`• ${obs}`, pageWidth - 35);
        doc.text(obsLines, 18, y);
        y += obsLines.length * 4.5;
        if (y > 270) { doc.addPage(); y = 20; }
      }
      y += 3;
    }

    if (data.aiInsight.recommendations && data.aiInsight.recommendations.length > 0) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.text("Recommendations:", 15, y);
      y += 5;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      for (const rec of data.aiInsight.recommendations) {
        const recLines = doc.splitTextToSize(`→ ${rec}`, pageWidth - 35);
        doc.text(recLines, 18, y);
        y += recLines.length * 4.5;
        if (y > 270) { doc.addPage(); y = 20; }
      }
    }
  }

  // --- Alert History ---
  if (data.alerts.length > 0) {
    if (y > 220) { doc.addPage(); y = 20; }
    y += 8;

    doc.setFontSize(14);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(30, 30, 50);
    doc.text(`Alert History (${data.alerts.length})`, 15, y);
    y += 8;

    (doc as any).autoTable({
      startY: y,
      head: [["Date", "Severity", "Type", "Message"]],
      body: data.alerts.slice(0, 20).map(a => [
        new Date(a.created_at).toLocaleString(),
        a.severity.toUpperCase(),
        a.type,
        a.message.length > 60 ? a.message.slice(0, 57) + "..." : a.message,
      ]),
      theme: "striped",
      headStyles: { fillColor: [60, 70, 130], fontSize: 8 },
      bodyStyles: { fontSize: 8 },
      margin: { left: 15, right: 15 },
      columnStyles: {
        0: { cellWidth: 35 },
        1: { cellWidth: 20 },
        2: { cellWidth: 20 },
      },
    });
  }

  // --- Footer ---
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(7);
    doc.setTextColor(150, 150, 160);
    doc.text(
      `SafeWatch · Biomedical Engineering PFA · Page ${i}/${totalPages}`,
      pageWidth / 2,
      doc.internal.pageSize.getHeight() - 8,
      { align: "center" }
    );
  }

  // Save
  const filename = `SafeWatch-Report-${data.patient.name.replace(/\s+/g, "-")}-${new Date().toISOString().split("T")[0]}.pdf`;
  doc.save(filename);
  return filename;
}
