export async function generateInterviewReportPdf(params: {
  candidateName: string;
  interviewType: string;
  companyName: string;
  roleTitle: string;
  dateStr: string;
  overallScore: number;
  communicationScore: number;
  technicalScore: number;
  confidenceScore: number;
  ratingBand: string;
  summaryStatement: string;
  strengths: string[];
  weaknesses: string[];
  improvementPlan: string[];
  responses: Array<{ order: number; questionText: string; answerText: string }>;
}): Promise<Buffer> {
  const PDFDocument = (await import('pdfkit')).default;
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fontSize(20).fillColor('#1e293b').text('AI Mock Interview Report', { align: 'left' });
    doc.moveDown(0.3);
    doc
      .fontSize(10)
      .fillColor('#64748b')
      .text(
        `Candidate: ${params.candidateName} | Type: ${params.interviewType.toUpperCase()} | Company: ${params.companyName || 'General'} | Role: ${params.roleTitle || 'General'} | Date: ${params.dateStr}`
      );
    doc.moveDown(1);

    doc.fontSize(14).fillColor('#0f172a').text(`Overall Score: ${params.overallScore}/100 (${params.ratingBand})`);
    doc
      .fontSize(11)
      .fillColor('#334155')
      .text(
        `Communication: ${params.communicationScore} | Technical: ${params.technicalScore} | Confidence: ${params.confidenceScore}`
      );
    doc.moveDown(0.8);

    if (params.summaryStatement) {
      doc.fontSize(12).fillColor('#0f172a').text('Executive Summary');
      doc.fontSize(10).fillColor('#334155').text(params.summaryStatement);
      doc.moveDown(0.8);
    }

    if (params.strengths.length) {
      doc.fontSize(12).fillColor('#0f172a').text('Strengths');
      for (const s of params.strengths) {
        doc.fontSize(10).fillColor('#15803d').text(`â€¢ ${s}`);
      }
      doc.moveDown(0.6);
    }

    if (params.weaknesses.length) {
      doc.fontSize(12).fillColor('#0f172a').text('Areas for Improvement');
      for (const w of params.weaknesses) {
        doc.fontSize(10).fillColor('#b45309').text(`â€¢ ${w}`);
      }
      doc.moveDown(0.6);
    }

    if (params.improvementPlan.length) {
      doc.fontSize(12).fillColor('#0f172a').text('Actionable Improvement Plan');
      for (const p of params.improvementPlan) {
        doc.fontSize(10).fillColor('#334155').text(`â€¢ ${p}`);
      }
      doc.moveDown(0.8);
    }

    if (params.responses.length) {
      doc.fontSize(12).fillColor('#0f172a').text('Question & Answer Transcript');
      doc.moveDown(0.3);
      for (const r of params.responses) {
        doc.fontSize(10).fillColor('#0f172a').text(`Q${r.order}: ${r.questionText}`);
        doc.fontSize(9.5).fillColor('#475569').text(`A: ${r.answerText || '[No answer provided]'}`);
        doc.moveDown(0.5);
      }
    }

    doc.end();
  });
}
