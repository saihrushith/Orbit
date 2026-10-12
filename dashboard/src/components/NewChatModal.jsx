import React, { useState } from 'react';
import { X, UserPlus, Phone, User, Briefcase, MessageSquare } from 'lucide-react';

export default function NewChatModal({ isOpen, onClose, onCreateChat }) {
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [profession, setProfession] = useState('Occupational Therapist');
  const [initialMessage, setInitialMessage] = useState('Hi! Shelly here from Orbit AU. We help healthcare professionals find roles in Australia.');

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleanPhone = phone.replace(/\D/g, '');
    if (!cleanPhone) {
      alert('Please enter a valid phone number with country code (e.g. 61424035081 or 919876543210).');
      return;
    }

    onCreateChat({
      phone: cleanPhone,
      name: name.trim() || `+${cleanPhone}`,
      profession,
      initialMessage: initialMessage.trim()
    });

    onClose();
  };

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(0,0,0,0.7)',
      backdropFilter: 'blur(4px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 110
    }}>
      <div style={{
        backgroundColor: 'var(--wa-sidebar-bg)',
        border: '1px solid var(--wa-border)',
        borderRadius: '14px',
        padding: '24px',
        width: '460px',
        maxWidth: '92%',
        boxShadow: '0 16px 40px rgba(0,0,0,0.5)',
        display: 'flex',
        flexDirection: 'column',
        gap: '18px'
      }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <UserPlus size={20} color="var(--wa-green)" />
            <h3 style={{ fontSize: '17px', fontWeight: 600, color: 'var(--wa-text-primary)', margin: 0 }}>
              Start New WhatsApp Candidate Chat
            </h3>
          </div>
          <button onClick={onClose} style={{ color: 'var(--wa-icon-default)' }}>
            <X size={20} />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* Phone */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--wa-text-primary)' }}>
              Phone Number (with Country Code) *
            </label>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              backgroundColor: 'var(--wa-header-bg)',
              borderRadius: '8px',
              border: '1px solid var(--wa-border)',
              padding: '8px 12px',
              gap: '8px'
            }}>
              <Phone size={16} color="var(--wa-icon-default)" />
              <input
                type="text"
                required
                placeholder="e.g. 61424035081 or 917780817188"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  fontSize: '13.5px',
                  color: 'var(--wa-text-primary)',
                  width: '100%'
                }}
              />
            </div>
          </div>

          {/* Candidate Name */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--wa-text-primary)' }}>
              Candidate Name (Optional)
            </label>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              backgroundColor: 'var(--wa-header-bg)',
              borderRadius: '8px',
              border: '1px solid var(--wa-border)',
              padding: '8px 12px',
              gap: '8px'
            }}>
              <User size={16} color="var(--wa-icon-default)" />
              <input
                type="text"
                placeholder="e.g. Dr. Ramesh Kumar"
                value={name}
                onChange={(e) => setName(e.target.value)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  fontSize: '13.5px',
                  color: 'var(--wa-text-primary)',
                  width: '100%'
                }}
              />
            </div>
          </div>

          {/* Profession */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--wa-text-primary)' }}>
              Profession / Sector
            </label>
            <select
              value={profession}
              onChange={(e) => setProfession(e.target.value)}
              style={{
                backgroundColor: 'var(--wa-header-bg)',
                borderRadius: '8px',
                border: '1px solid var(--wa-border)',
                padding: '9px 12px',
                fontSize: '13.5px',
                color: 'var(--wa-text-primary)'
              }}
            >
              <option value="Occupational Therapist">Occupational Therapist</option>
              <option value="Speech Pathologist">Speech Pathologist</option>
              <option value="Sonographer">Sonographer</option>
              <option value="Scania Heavy Vehicle Technician">Scania Heavy Vehicle Technician</option>
              <option value="Physiotherapist">Physiotherapist</option>
              <option value="Nurse">Registered Nurse</option>
              <option value="189 Skilled Visa">189 Skilled Visa Candidate</option>
              <option value="485 Graduate Visa">485 Graduate Visa Candidate</option>
              <option value="Visitor Visa">Visitor Visa Candidate</option>
            </select>
          </div>

          {/* Initial Message */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <label style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--wa-text-primary)' }}>
              Initial Greeting Message
            </label>
            <textarea
              rows={3}
              value={initialMessage}
              onChange={(e) => setInitialMessage(e.target.value)}
              style={{
                backgroundColor: 'var(--wa-header-bg)',
                borderRadius: '8px',
                border: '1px solid var(--wa-border)',
                padding: '10px 12px',
                fontSize: '13px',
                color: 'var(--wa-text-primary)',
                lineHeight: '1.4'
              }}
            />
          </div>

          {/* Submit */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary hover-scale"
              style={{
                padding: '8px 16px',
                fontSize: '13px'
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-primary hover-scale"
              style={{
                padding: '8px 20px',
                fontSize: '13px',
                fontWeight: 700
              }}
            >
              Create Chat
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
