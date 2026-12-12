import datetime
from database import SessionLocal, engine, Base
import models
from predict_service import predictor_instance
from shap_explainer import shap_service_instance

def seed_database():
    if engine.dialect.name != "sqlite":
        raise RuntimeError("Demo seeding is restricted to local SQLite.")
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()

    # Clear existing if needed
    db.query(models.Alert).delete()
    db.query(models.Prediction).delete()
    db.query(models.VitalsEntry).delete()
    db.query(models.Patient).delete()
    db.query(models.User).delete()
    db.commit()

    print("Seeding initial users...")
    doc1 = models.User(
        name="Dr. Sarah Jenkins, MD",
        email="doctor@hospital.org",
        password_hash="doctor123",
        role="doctor",
        department="MICU / Critical Care"
    )
    doc2 = models.User(
        name="Dr. Michael Vance, MD",
        email="michael.vance@hospital.org",
        password_hash="doctor123",
        role="doctor",
        department="SICU / Surgery"
    )
    admin1 = models.User(
        name="Admin Marcus Vance",
        email="admin@hospital.org",
        password_hash="admin123",
        role="admin",
        department="Hospital Operations"
    )
    db.add_all([doc1, doc2, admin1])
    db.commit()

    print("Seeding demo patients...")
    p1 = models.Patient(
        patient_code="PT-1001",
        name="Robert Chen",
        age=62,
        gender="Male",
        contact="+1 (555) 234-5678",
        admission_date=datetime.datetime.utcnow() - datetime.timedelta(days=2),
        department="MICU",
        bed_number="Bed 04",
        medical_history="Hypertension, Type 2 Diabetes"
    )
    p2 = models.Patient(
        patient_code="PT-1002",
        name="Elena Rostova",
        age=54,
        gender="Female",
        contact="+1 (555) 876-5432",
        admission_date=datetime.datetime.utcnow() - datetime.timedelta(days=1),
        department="SICU",
        bed_number="Bed 12",
        medical_history="Post-operative colectomy, Asthma"
    )
    p3 = models.Patient(
        patient_code="PT-1003",
        name="Arthur Pendelton",
        age=71,
        gender="Male",
        contact="+1 (555) 432-1098",
        admission_date=datetime.datetime.utcnow() - datetime.timedelta(hours=14),
        department="MICU",
        bed_number="Bed 01 (ICU)",
        medical_history="CKD Stage 3, COPD, Coronary Artery Disease"
    )
    p4 = models.Patient(
        patient_code="PT-1004",
        name="Maria Garcia",
        age=48,
        gender="Female",
        contact="+1 (555) 987-6543",
        admission_date=datetime.datetime.utcnow() - datetime.timedelta(hours=8),
        department="CCU",
        bed_number="Bed 08",
        medical_history="Pneumonia, Cholecystectomy history"
    )

    db.add_all([p1, p2, p3, p4])
    db.commit()

    # Helper function to add vitals & prediction
    def add_vitals_and_pred(patient, hours_ago, hr, temp, resp, sbp, dbp, spo2, wbc, lactate, platelets, creatinine, bilirubin, urine):
        time_point = datetime.datetime.utcnow() - datetime.timedelta(hours=hours_ago)
        map_val = (sbp + 2 * dbp) / 3.0
        
        v = models.VitalsEntry(
            patient_id=patient.id,
            timestamp=time_point,
            hr=hr, temp=temp, resp_rate=resp, sbp=sbp, dbp=dbp, map=map_val,
            spo2=spo2, wbc=wbc, lactate=lactate, platelets=platelets,
            creatinine=creatinine, bilirubin=bilirubin, urine_output=urine,
            additional_labs={"pH": 7.35, "FiO2": 0.35, "BUN": 18.0}
        )
        db.add(v)
        db.commit()
        db.refresh(v)

        vitals_dict = {
            'hr': hr, 'temp': temp, 'resp_rate': resp, 'sbp': sbp, 'dbp': dbp, 'map': map_val,
            'spo2': spo2, 'wbc': wbc, 'lactate': lactate, 'platelets': platelets,
            'creatinine': creatinine, 'bilirubin': bilirubin, 'urine_output': urine
        }

        lgbm_score, rf_score, xgb_score, ensemble_score, risk_tier = predictor_instance.predict(
            vitals=vitals_dict, patient_age=patient.age, patient_gender=patient.gender
        )

        shap_factors = shap_service_instance.explain(vitals=vitals_dict, risk_score=ensemble_score)

        pred = models.Prediction(
            patient_id=patient.id,
            vitals_entry_id=v.id,
            risk_score=ensemble_score,
            risk_tier=risk_tier,
            model_used="LightGBM Ensemble (PhysioNet 2019)",
            confidence_score=95.2,
            rf_score=rf_score,
            xgb_score=xgb_score,
            lgbm_score=lgbm_score,
            shap_top_factors=shap_factors,
            created_at=time_point
        )
        db.add(pred)
        db.commit()
        db.refresh(pred)

        if risk_tier == "High":
            alert_msg = f"CRITICAL SEPSIS RED ALERT: Patient {patient.name} ({patient.patient_code}) evaluated at {ensemble_score:.1f}% risk. Immediate clinical attention required."
            alert = models.Alert(
                patient_id=patient.id,
                prediction_id=pred.id,
                message=alert_msg,
                risk_level="High",
                acknowledged=False,
                created_at=time_point
            )
            db.add(alert)
            db.commit()

    print("Seeding clinical time-series vitals & longitudinal predictions...")
    # Patient 1: Stable Low Risk
    add_vitals_and_pred(p1, 24, 72, 36.8, 16, 122, 78, 98.5, 6.8, 0.9, 260, 0.8, 0.6, 60)
    add_vitals_and_pred(p1, 12, 75, 37.0, 15, 118, 75, 99.0, 7.1, 1.0, 255, 0.9, 0.7, 55)

    # Patient 2: Elena Rostova - Worsening Trend across 12 hours (38.5% -> 64.2% -> 91.5%)
    add_vitals_and_pred(p2, 12, 88, 37.6, 19, 114, 72, 96.0, 9.4, 1.4, 210, 1.1, 0.8, 45)
    add_vitals_and_pred(p2, 6,  104, 38.4, 23, 102, 64, 93.5, 12.8, 2.3, 160, 1.6, 1.1, 35)
    add_vitals_and_pred(p2, 1,  118, 38.9, 27, 88, 54, 90.0, 16.5, 4.2, 92, 2.4, 1.8, 20)

    # Patient 3: Arthur Pendelton - Severe Critical High Risk
    add_vitals_and_pred(p3, 2,  124, 39.1, 29, 82, 50, 88.5, 19.2, 5.1, 78, 3.1, 2.4, 15)

    # Patient 4: Maria Garcia - Moderate Risk
    add_vitals_and_pred(p4, 4,  96, 38.1, 21, 106, 68, 94.5, 11.5, 1.9, 185, 1.2, 0.9, 40)

    print("Database seeding completed successfully!")

if __name__ == "__main__":
    seed_database()
