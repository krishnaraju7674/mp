import { AndroidDownload } from './AppUpdate';
import { Capacitor } from '@capacitor/core';
import { ArrowRight, Activity, Stethoscope, HeartPulse, UserRound, FileText, Bell, Brain } from 'lucide-react';
import { UserRole } from '../types';

export function Brand() {
  return <span className="brand"><span><Activity size={23}/></span>Sepsis<b>CDSS</b></span>;
}

const portals = [
  { role: 'doctor', title: 'Doctor Portal', Icon: Stethoscope, text: 'Review patient trends, clinical notes and risk factors.' },
  { role: 'nurse', title: 'Nurse Station', Icon: HeartPulse, text: 'Record vitals, manage tasks and respond to alerts.' },
  { role: 'patient', title: 'Patient Portal', Icon: UserRound, text: 'See your measurements, care team and reports.' },
] as const;

export function Welcome({ open }: { open: (role: UserRole) => void }) {
  return <div className="welcome">
    <header><a href="#home"><Brand/></a>
      <nav><a href="#portals">Portals</a><a href="#features">Features</a><a href="#about">About the model</a></nav>
      <button className="primary" onClick={() => open('doctor')}>Sign in <ArrowRight size={17}/></button>
    </header>
    <section id="home" className="intro">
      <div>
        <strong className="eyebrow"><Activity size={18}/> Clinical decision support</strong>
        <h1>Early sepsis <br/> <em>risk prediction</em></h1>
        <p>Review clinical reports, track changes in vital signs and explore the factors behind each risk prediction.</p>
        <div className="actions"><a className="primary" href="#portals">Choose your portal <ArrowRight size={18}/></a>
          <a href="#about">How it works</a></div>
      </div>
      <img src="/team.png" alt="Doctor and nurse reviewing a patient record together"/>
    </section>
    <section id="portals">
      <h2>Choose your portal</h2>
      <div className="three">
        {portals.map(({role, title, text, Icon}) => <button key={role} onClick={() => open(role)}>
          <span className="tile"><Icon/></span><ArrowRight size={20}/><h3>{title}</h3><p>{text}</p>
        </button>)}
      </div>
    </section>
    {Capacitor.getPlatform() === 'web' && <AndroidDownload/>}
    <section id="features"  className="three">
      <div><Brain/> Risk Prediction</div><div><FileText/> Clinical Analysis</div><div><Bell/> Intelligent Alerts</div>
    </section>
    <section id="about">
      {Capacitor.getPlatform() === 'android' && <button className="action" onClick={() => window.dispatchEvent(new Event('check-update'))}>Check for updates</button>}
      <h2>How the model works</h2>
      <p>Care teams review measurements before analysis. A logistic regression model trained on the PhysioNet 2019 benchmark estimates risk. SHAP shows how each input influenced the model output.</p>
      <p>Research prototype · Clinical decision support only · Not a diagnostic replacement</p>
    </section>
  </div>;
}
