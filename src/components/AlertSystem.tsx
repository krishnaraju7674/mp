import React, { useState, useEffect } from 'react';
import { AlertItem } from '../types';
import { acknowledgeAlert } from '../services/api';
import { AlertTriangle, ShieldAlert, CheckCircle2, Bell, Filter, Check } from 'lucide-react';

interface AlertSystemProps {
  alerts: AlertItem[];
  onAcknowledgeAlert: (id: string) => void;
  onSelectPatient: (patientId: string) => void;
}

export const AlertSystem: React.FC<AlertSystemProps> = ({
  alerts,
  onAcknowledgeAlert,
  onSelectPatient
}) => {
  const [filter, setFilter] = useState<'All' | 'Unread' | 'Acknowledged'>('Unread');

  const filteredAlerts = alerts.filter((a) => {
    if (filter === 'Unread') return !a.acknowledged;
    if (filter === 'Acknowledged') return a.acknowledged;
    return true;
  });

  return (
    <div className="space-y-6">
      
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 glass-panel p-6 rounded-2xl border border-clinical-border/40">
        <div>
          <div className="flex items-center space-x-2">
            <span className="w-2.5 h-2.5 rounded-full bg-clinical-red animate-ping" />
            <span className="text-xs font-mono font-bold text-clinical-red uppercase tracking-wider">In-App Clinical Alert System</span>
          </div>
          <h1 className="text-xl font-bold font-header text-white mt-1">Emergency Sepsis Risk Notifications</h1>
          <p className="text-xs text-clinical-muted mt-0.5">Automated threshold triggers & physician notification logs</p>
        </div>

        {/* Filter Controls */}
        <div className="flex items-center space-x-2 bg-clinical-surface p-1 rounded-xl border border-clinical-border/30">
          {(['Unread', 'All', 'Acknowledged'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all ${
                filter === f
                  ? 'bg-clinical-teal/20 text-clinical-teal border border-clinical-teal/40 shadow-glow-teal'
                  : 'text-clinical-muted hover:text-white'
              }`}
            >
              {f} ({alerts.filter(a => f === 'Unread' ? !a.acknowledged : f === 'Acknowledged' ? a.acknowledged : true).length})
            </button>
          ))}
        </div>
      </div>

      {/* Alert Feed List */}
      <div className="space-y-3">
        {filteredAlerts.length === 0 ? (
          <div className="glass-panel p-12 rounded-2xl text-center border border-clinical-border/30">
            <CheckCircle2 className="w-10 h-10 text-clinical-teal mx-auto mb-3" />
            <h3 className="text-sm font-semibold text-white">No Matching Notifications</h3>
            <p className="text-xs text-clinical-muted mt-1">All critical notifications have been reviewed and acknowledged.</p>
          </div>
        ) : (
          filteredAlerts.map((alert) => (
            <div
              key={alert.id}
              className={`p-5 rounded-2xl border transition-all ${
                alert.acknowledged
                  ? 'glass-panel opacity-60 border-clinical-border/20'
                  : 'glass-card-alert border-clinical-red/60 shadow-2xl'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start space-x-3">
                  <div className={`p-2.5 rounded-xl border mt-0.5 ${
                    alert.acknowledged ? 'bg-clinical-surface text-clinical-muted border-clinical-border/30' : 'bg-clinical-red/20 text-clinical-red border-clinical-red/40'
                  }`}>
                    <ShieldAlert className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center space-x-2">
                      <span
                        onClick={() => onSelectPatient(alert.patient_id)}
                        className="font-bold text-sm text-white hover:text-clinical-teal cursor-pointer"
                      >
                        {alert.patient_name}
                      </span>
                      <span className="text-xs font-mono px-2 py-0.5 rounded bg-clinical-card border border-clinical-border/40 text-clinical-muted font-bold">
                        {alert.patient_code}
                      </span>
                      <span className="text-xs font-mono px-2 py-0.5 rounded bg-clinical-red/20 text-clinical-red font-bold uppercase">
                        {alert.risk_level} Risk
                      </span>
                    </div>

                    <p className="text-xs text-clinical-text mt-1.5 leading-relaxed">{alert.message}</p>
                    <span className="text-[10px] font-mono text-clinical-muted mt-2 block">
                      Triggered at: {new Date(alert.created_at).toLocaleString()}
                    </span>
                  </div>
                </div>

                <div className="flex items-center space-x-2 self-end sm:self-center">
                  <button
                    onClick={() => onSelectPatient(alert.patient_id)}
                    className="px-3.5 py-2 rounded-xl bg-clinical-card border border-clinical-border/40 text-xs font-semibold text-white hover:border-clinical-teal transition-all"
                  >
                    View Patient Record
                  </button>

                  {!alert.acknowledged && (
                    <button
                      onClick={() => onAcknowledgeAlert(alert.id)}
                      className="px-4 py-2 rounded-xl bg-clinical-red text-white text-xs font-bold hover:bg-red-600 shadow-glow-red transition-all flex items-center space-x-1"
                    >
                      <Check className="w-4 h-4 mr-1" />
                      <span>Acknowledge</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

    </div>
  );
};
