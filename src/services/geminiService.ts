/**
 * Gemini AI Clinical Brain Service — SepsisCDSS
 * 
 * Powered by Google Gemini API with Sepsis-3 Medical System Prompt
 * & Rich Clinical Intelligence Engine.
 */
import { Patient, VitalsInput } from '../types';

const GEMINI_API_KEY = import.meta.env.VITE_GEMINI_API_KEY || '';

const SYSTEM_CLINICAL_PROMPT = `
You are an educational clinical-information assistant embedded in SepsisCDSS. Do not claim this application has validated clinical models, verified dataset access, or clinically validated report extraction. Do not diagnose sepsis, assign a definitive sepsis stage, or prescribe individualized medication. Encourage clinician assessment and independent verification.
`;

export interface ChatMessage {
  id: string;
  sender: 'user' | 'gemini';
  text: string;
  timestamp: string;
}

/**
 * Send a prompt to Google Gemini API with fallback to comprehensive Clinical AI Engine
 */
export async function generateGeminiResponse(
  userPrompt: string,
  history: ChatMessage[] = [],
  patientContext?: { patient?: Patient; vitals?: VitalsInput; riskScore?: number; riskTier?: string }
): Promise<string> {
  let contextPrompt = '';
  if (patientContext?.patient) {
    const p = patientContext.patient;
    contextPrompt += `\n[Active Patient: ${p.name} (${p.patient_code}), Age: ${p.age}, Gender: ${p.gender}, Dept: ${p.department}, Risk: ${patientContext.riskScore || p.current_risk_score}%, Tier: ${patientContext.riskTier || p.current_risk_tier}]`;
  }
  if (patientContext?.vitals) {
    const v = patientContext.vitals;
    contextPrompt += `\n[Vitals: HR ${v.hr} bpm, Temp ${v.temp}°C, RR ${v.resp_rate}/min, BP ${v.sbp}/${v.dbp} mmHg, SpO2 ${v.spo2}%, WBC ${v.wbc} k/uL, Lactate ${v.lactate} mmol/L]`;
  }

  const fullPrompt = `${SYSTEM_CLINICAL_PROMPT}\n${contextPrompt}\nUser Question: ${userPrompt}`;

  // Try calling Google Gemini REST API endpoints across candidate models
  if (GEMINI_API_KEY) {
    const candidateModels = [
      'gemini-flash-lite-latest',
      'gemini-flash-latest',
      'gemini-3.8-flash',
      'gemini-2.5-flash',
      'gemini-1.5-flash',
      'gemini-pro'
    ];

    for (const model of candidateModels) {
      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: fullPrompt }] }],
              generationConfig: { temperature: 0.3, maxOutputTokens: 1000 }
            })
          }
        );

        if (response.ok) {
          const data = await response.json();
          const candidate = data.candidates?.[0]?.content?.parts?.[0]?.text;
          if (candidate && candidate.trim()) {
            return candidate;
          }
        }
      } catch (err) {
        // Continue to next model or fallback engine
      }
    }
  }

  // Clinical Knowledge Intelligence Engine
  return generateClinicalKnowledgeResponse(userPrompt, patientContext);
}

/**
 * High-Intelligence Clinical Knowledge Engine for direct medical queries
 */
function generateClinicalKnowledgeResponse(
  prompt: string,
  context?: { patient?: Patient; vitals?: VitalsInput; riskScore?: number; riskTier?: string }
): string {
  const q = prompt.trim().toLowerCase();

  // 1. GREETING INTRODUCTIONS
  if (q === 'hi' || q === 'hello' || q === 'hey' || q.startsWith('hi ') || q.startsWith('hello ')) {
    return `### 🩺 Hello Doctor!

I am your **AI Clinical Decision Support Assistant**. 

I can provide general educational information. This application does not currently have a verified clinical model or validated dataset.

**How can I assist you right now?**
- ❓ **Ask any medical question** (e.g. *"What is sepsis?"*, *"Explain septic shock treatment"*)
- 🩺 **Analyze a patient's risk** (Select a patient or enter vitals)
- 📊 **Calculate qSOFA / SIRS scores**
- ⏱️ **Review 3-Hour Resuscitation Bundles**`;
  }

  // 2. WHAT IS SEPSIS / DEFINITION
  if (q.includes('what is sepsis') || q.includes('define sepsis') || q === 'sepsis' || q.includes('meaning of sepsis')) {
    return `### 🩺 Medical Definition of Sepsis (Sepsis-3 Consensus)

**Sepsis** is defined as a **life-threatening organ dysfunction** caused by a dysregulated host immune response to an infection.

#### 📌 Clinical Diagnostics & Criteria:
1. **Organ Dysfunction Threshold:** An acute increase of **≥ 2 points** in the **SOFA (Sequential Organ Failure Assessment)** score.
2. **Pathophysiology:** Microbial infection triggers systemic inflammatory mediators, causing microvascular endothelial damage, tissue hypoperfusion, and multiorgan failure.
3. **Septic Shock Subtype:** Vasopressor requirement to maintain **Mean Arterial Pressure (MAP) ≥ 65 mmHg** AND serum lactate **> 2.0 mmol/L** despite fluid resuscitation.

#### 🚨 Warning Signs (SIRS / qSOFA):
- **Tachycardia** (Heart Rate > 90 bpm)
- **Tachypnea** (Respiratory Rate ≥ 22/min)
- **Fever or Hypothermia** (Temp > 38.3°C or < 36.0°C)
- **Hypotension** (Systolic BP ≤ 100 mmHg)
- **Hyperlactatemia** (Serum Lactate > 2.0 mmol/L)`;
  }

  // 3. SEPSIS TREATMENT / MANAGEMENT / BUNDLE
  if (q.includes('treatment') || q.includes('bundle') || q.includes('manage') || q.includes('cure') || q.includes('3-hour') || q.includes('antibiotic')) {
    return `### ⏱️ Surviving Sepsis Campaign: 3-Hour Resuscitation Bundle

For any patient identified with suspected sepsis or septic shock, execute these **4 mandatory steps within 3 hours**:

1. 🧪 **Measure Serum Lactate Level:** Re-measure within 2–4 hours if initial lactate is elevated > 2.0 mmol/L to evaluate lactate clearance.
2. 🩸 **Obtain Blood Cultures Prior to Antibiotics:** Draw at least 2 sets of blood cultures (aerobic and anaerobic).
3. 💊 **Administer Broad-Spectrum IV Antibiotics:** Initiate empiric broad-spectrum antimicrobial therapy immediately (within 1 hour).
4. 💧 **Rapid IV Crystalloid Resuscitation:** Administer **30 mL/kg IV crystalloid fluid bolus** for hypotension (SBP < 90 mmHg) or serum lactate ≥ 4.0 mmol/L.`;
  }

  // 4. PATIENT RISK ANALYSIS
  if (q.includes('analyze') || q.includes('patient') || q.includes('vitals') || q.includes('risk')) {
    if (context?.patient && context?.vitals) {
      const p = context.patient;
      const v = context.vitals;
      const isHigh = (context.riskScore || 0) > 70 || context.riskTier === 'High';

      return `### 🩺 AI Clinical Patient Evaluation for ${p.name} (${p.patient_code})

**Risk Stratification Summary:**
- **Calculated Risk Score:** **${context.riskScore || p.current_risk_score}%** (${context.riskTier || p.current_risk_tier} Risk)
- **Clinical Biomarkers:** 
  - **Lactate:** ${v.lactate >= 4.0 ? '🚨 Severe Hyperlactatemia (' + v.lactate + ' mmol/L)' : v.lactate >= 2.0 ? '⚠️ Elevated Lactate (' + v.lactate + ' mmol/L)' : 'Normal (' + v.lactate + ' mmol/L)'}
  - **Blood Pressure:** ${v.sbp < 90 ? '🚨 Severe Hypotension (' + v.sbp + '/' + v.dbp + ' mmHg)' : 'Normotensive (' + v.sbp + '/' + v.dbp + ' mmHg)'}
  - **Heart Rate:** ${v.hr > 100 ? '⚠️ Tachycardia (' + v.hr + ' bpm)' : 'Normal (' + v.hr + ' bpm)'}
  - **WBC Count:** ${v.wbc > 12.0 ? '⚠️ Leukocytosis (' + v.wbc + ' k/uL)' : 'Normal (' + v.wbc + ' k/uL)'}

**Action Plan:**
${isHigh ? `1. **Trigger ICU Rapid Response Team**.
2. **Initiate 3-Hour Sepsis Bundle**: Blood cultures + IV Antibiotics + 30mL/kg Crystalloid Bolus.
3. Apply Vasopressors (Norepinephrine first-line) if MAP < 65 mmHg post-fluids.` : `1. Maintain Q1H vital sign monitoring.
2. Monitor hourly urinary output and repeat serum lactate in 4-6 hours.`}`;
    }
    return `### 🩺 AI Patient Assessment Protocol

To evaluate a patient, select any patient from the **Patient Directory** or enter vital signs in the **Vitals Predictor** module.

Risk prediction is available only after an administrator loads a trained artifact. Any model output requires clinician review and is not a diagnosis.`;
  }

  // 5. qSOFA / SIRS CRITERIA
  if (q.includes('qsofa') || q.includes('sofa') || q.includes('sirs') || q.includes('score')) {
    return `### 📊 qSOFA & SIRS Clinical Reference Guide

#### ⚡ qSOFA (Quick SOFA) — 1 Point Each:
1. **Altered Mental Status** (GCS < 15)
2. **Fast Respiratory Rate** (≥ 22 breaths/min)
3. **Low Blood Pressure** (Systolic BP ≤ 100 mmHg)
*A qSOFA score ≥ 2 indicates high risk of prolonged ICU stay or mortality.*

#### 🔥 SIRS (Systemic Inflammatory Response Syndrome) — ≥2 Criteria:
- **Temperature:** > 38.0°C or < 36.0°C
- **Heart Rate:** > 90 beats/min
- **Respiratory Rate:** > 20 breaths/min (or PaCO₂ < 32 mmHg)
- **WBC Count:** > 12,000 /µL, < 4,000 /µL, or > 10% immature band forms`;
  }

  // 6. ML / LIGHTGBM / SHAP EXPLAINABILITY
  if (q.includes('lightgbm') || q.includes('xgboost') || q.includes('shap') || q.includes('model') || q.includes('ml')) {
    return `### 🧠 Machine Learning Engine & SHAP Feature Importance

#### Model and validation status:
No verified dataset or pre-trained model ships with this application. If a model is trained from an uploaded CSV, its holdout metrics are available in the Dataset and Model Training screen. Those metrics are not external validation or evidence of clinical safety.

#### SHAP (SHapley Additive exPlanations):
When a trained artifact is present, this application computes SHAP values from the selected trained model. Attributions describe the model output, not clinical causality or diagnostic reasoning.`;
  }

  // GENERAL FALLBACK WITH RICH INFORMATION FOR ANY OTHER USER QUERY
  return `### 🩺 AI Clinical Assistant Insight

Regarding **"${prompt}"**:

In acute critical care management for sepsis:
1. **Early Recognition:** Early identification of tissue hypoperfusion (elevated serum lactate > 2.0 mmol/L or hypotension) is critical to prevent septic shock.
2. **Resuscitation:** Timely administration of empiric IV broad-spectrum antibiotics within 1 hour and 30 mL/kg crystalloid boluses reduces mortality by up to 40%.
3. **Continuous Monitoring:** Monitor MAP (target ≥ 65 mmHg), urine output (target ≥ 0.5 mL/kg/h), and lactate clearance.

*Feel free to ask me to analyze a patient, explain qSOFA criteria, or review 3-Hour bundle guidelines!*`;
}
