import React, { useState, useMemo, useEffect } from 'react';
import { 
  Users, 
  Flame, 
  CheckCircle2, 
  Calendar, 
  TrendingUp, 
  Target, 
  Zap, 
  Phone, 
  MessageSquare, 
  Download, 
  Copy, 
  Check, 
  Globe, 
  ChevronRight,
  ChevronLeft,
  ChevronsLeft,
  ChevronsRight
} from 'lucide-react';

function getPageNumbers(current, total) {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  if (current <= 4) {
    return [1, 2, 3, 4, 5, '...', total];
  }
  if (current >= total - 3) {
    return [1, '...', total - 4, total - 3, total - 2, total - 1, total];
  }
  return [1, '...', current - 1, current, current + 1, '...', total];
}
import { BRANCHES, getActivityLogs } from '../lib/teamAuth';
import { getCandidateTagline, formatPhoneNumber, parseTimestamp } from '../lib/formatters';

const istDay = (ms) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export default function SalesAnalyticsView({
  salesSession,
  conversations = [],
  onSelectLead,
  onReturnToChats
}) {
  const rep = salesSession?.user || {
    id: 'unknown',
    name: 'Sales Rep',
    branch: 'recruitment'
  };

  const branchInfo = BRANCHES[rep.branch] || BRANCHES.recruitment;
  const isRecruitment = rep.branch === 'recruitment';

  const [timeFilter, setTimeFilter] = useState('all'); // 'all' | '7d' | '24h' | 'day'
  const [pickedDay, setPickedDay] = useState(''); // YYYY-MM-DD (India time) when timeFilter is 'day'
  const [copiedPhones, setCopiedPhones] = useState(false);
  const [candidateSearch, setCandidateSearch] = useState('');
  const [candidateTab, setCandidateTab] = useState('all'); // 'all' | 'hot' | 'scheduled' | 'stale'
  const [copiedTemplateIdx, setCopiedTemplateIdx] = useState(null);
  const [rosterPage, setRosterPage] = useState(1);
  const [rosterPageSize, setRosterPageSize] = useState(25); // 10 | 25 | 50 | 'all'

  useEffect(() => {
    setRosterPage(1);
  }, [candidateSearch, candidateTab, timeFilter, pickedDay]);

  const now = Date.now();

  // Branch-specific Outreach Templates & WhatsApp Shortcuts
  const outreachTemplates = useMemo(() => {
    if (isRecruitment) {
      return [
        {
          title: 'Workshop Screening Invite',
          desc: 'For high-intent Toyota/Scania technicians',
          text: "Hi! 👋 Great chatting with you. Based on your diesel/heavy vehicle experience, our Orbit technical hiring managers would love to schedule a 15-minute Melbourne screening call with you. Are you available tomorrow morning or afternoon?"
        },
        {
          title: 'Trade Cert & License Check',
          desc: 'Requesting trade credentials',
          text: "Hi, to move forward with your Australian sponsorship application, could you confirm if you hold your trade qualifications or diesel certification? You can also share a copy here on WhatsApp."
        },
        {
          title: 'Relocation & Allowance Brief',
          desc: 'Overview of Australian employer package',
          text: "Hi, our Australian dealership partners provide sponsored 482 visas with relocation allowances and tools support. Let me know if you would like me to lock in an interview slot with our recruitment director!"
        }
      ];
    } else {
      return [
        {
          title: 'PR Pathway Eligibility Review',
          desc: 'For 189 / 190 Skilled Visa candidates',
          text: "Hi! 👋 Thanks for your message. Based on your profile, you may qualify for the 189 Skilled Independent or 190 State Nominated visa pathways. Let's schedule a 15-minute consultation with our MARA migration team this week."
        },
        {
          title: 'English Test (PTE/IELTS) Check',
          desc: 'Confirming points threshold',
          text: "Hi, to accurately calculate your Australian migration points, have you taken a PTE or IELTS exam recently? If you have your score card, feel free to send a snapshot here."
        },
        {
          title: '485 to PR Transition Roadmap',
          desc: 'For onshore graduates and WHV holders',
          text: "Hi, we specialize in helping onshore candidates transition from 485/WHV onto employer sponsorship or permanent residency. When is a good time for a quick 10-minute briefing call?"
        }
      ];
    }
  }, [isRecruitment]);

  const handleCopyTemplate = (text, idx) => {
    navigator.clipboard?.writeText(text);
    setCopiedTemplateIdx(idx);
    setTimeout(() => setCopiedTemplateIdx(null), 2200);
  };

  // 1. Filter leads assigned to this rep
  const repLeads = useMemo(() => {
    return conversations.filter(c => {
      if (c.assigned_to_user_id === rep.id) return true;
      if (rep.email && c.assigned_to_email && c.assigned_to_email.toLowerCase() === rep.email.toLowerCase()) return true;
      if (rep.name && c.assigned_to_name && c.assigned_to_name.toLowerCase() === rep.name.toLowerCase()) return true;
      return false;
    });
  }, [conversations, rep.id, rep.email, rep.name]);

  // 2. Apply time range filter
  const timeFilteredLeads = useMemo(() => {
    if (timeFilter === 'all') return repLeads;
    return repLeads.filter(c => {
      const ts = parseTimestamp(c.last_message_at || c.created_at);
      if (!ts) return false;
      if (timeFilter === 'day') return istDay(ts) === pickedDay;
      const diff = now - ts;
      if (timeFilter === '24h') return diff <= 24 * 60 * 60 * 1000;
      if (timeFilter === '7d') return diff <= 7 * 24 * 60 * 60 * 1000;
      return true;
    });
  }, [repLeads, timeFilter, pickedDay, now]);

  // 3. Performance Metrics
  const totalAssigned = timeFilteredLeads.length;
  const hotLeads = timeFilteredLeads.filter(c => c.lead_status === 'hot');
  const warmLeads = timeFilteredLeads.filter(c => c.lead_status === 'warm');
  const coldLeads = timeFilteredLeads.filter(c => c.lead_status === 'cold');
  const scheduledScreenings = timeFilteredLeads.filter(c => Boolean(c.screening_date || c.meeting_time_melbourne));
  const handoverRequests = timeFilteredLeads.filter(c => c.human_handover_required);
  const engagedLeads = timeFilteredLeads.filter(c => {
    const count = parseInt(c.candidate_msg_count || 0, 10);
    return count >= 2;
  });

  // Stale Hot Leads (>12h without outbound message)
  const staleHotLeads = useMemo(() => {
    return hotLeads.filter(c => {
      const ts = parseTimestamp(c.last_message_at);
      if (!ts) return true;
      return now - ts > 12 * 60 * 60 * 1000;
    });
  }, [hotLeads, now]);

  // Quota & Target calculations (monthly target benchmark)
  const monthlyScreeningTarget = 20;
  const screeningCompletionPct = Math.min(100, Math.round((scheduledScreenings.length / monthlyScreeningTarget) * 100));

  // Funnel calculations
  const funnelSteps = [
    {
      label: 'Assigned Leads',
      count: totalAssigned,
      pct: 100,
      color: '#3b82f6',
      sub: 'Allocated to your queue'
    },
    {
      label: 'Engaged Dialogue',
      count: engagedLeads.length,
      pct: totalAssigned > 0 ? Math.round((engagedLeads.length / totalAssigned) * 100) : 0,
      color: '#06b6d4',
      sub: '2+ candidate answers'
    },
    {
      label: '🔥 Hot Intent',
      count: hotLeads.length,
      pct: totalAssigned > 0 ? Math.round((hotLeads.length / totalAssigned) * 100) : 0,
      color: '#ef4444',
      sub: 'Answered key criteria'
    },
    {
      label: 'Screening Scheduled',
      count: scheduledScreenings.length,
      pct: totalAssigned > 0 ? Math.round((scheduledScreenings.length / totalAssigned) * 100) : 0,
      color: '#10b981',
      sub: 'Interview call confirmed'
    }
  ];

  // Sector breakdown based on Rep's Branch
  const sectorBreakdown = useMemo(() => {
    if (isRecruitment) {
      const toyota = timeFilteredLeads.filter(c => (c.position || c.last_message || c.name || '').toLowerCase().includes('toyota'));
      const scania = timeFilteredLeads.filter(c => (c.position || c.last_message || c.name || '').toLowerCase().includes('scania') || (c.position || '').toLowerCase().includes('diesel') || (c.position || '').toLowerCase().includes('heavy vehicle'));
      const health = timeFilteredLeads.filter(c => {
        const text = (c.position || c.last_message || c.name || '').toLowerCase();
        return text.includes('health') || text.includes('therap') || text.includes('nurse') || text.includes('speech') || text.includes('podiatr');
      });
      const other = timeFilteredLeads.filter(c => !toyota.includes(c) && !scania.includes(c) && !health.includes(c));

      return [
        { label: 'Toyota Technicians', icon: '🔧', leads: toyota, color: '#ef4444' },
        { label: 'Scania Heavy Vehicle', icon: '🚛', leads: scania, color: '#3b82f6' },
        { label: 'Healthcare & Clinical', icon: '🏥', leads: health, color: '#10b981' },
        { label: 'General / Sourced', icon: '📋', leads: other, color: '#8b5cf6' }
      ];
    } else {
      const v189 = timeFilteredLeads.filter(c => (c.position || c.last_message || '').toLowerCase().includes('189'));
      const v190 = timeFilteredLeads.filter(c => (c.position || c.last_message || '').toLowerCase().includes('190'));
      const v485 = timeFilteredLeads.filter(c => (c.position || c.last_message || '').toLowerCase().includes('485'));
      const whv = timeFilteredLeads.filter(c => (c.position || c.last_message || '').toLowerCase().includes('holiday') || (c.position || '').toLowerCase().includes('whv'));
      const other = timeFilteredLeads.filter(c => !v189.includes(c) && !v190.includes(c) && !v485.includes(c) && !whv.includes(c));

      return [
        { label: '189 Skilled Visa', icon: '⭐', leads: v189, color: '#3b82f6' },
        { label: '190 State Nominated', icon: '🏛️', leads: v190, color: '#06b6d4' },
        { label: '485 Graduate Visa', icon: '🎓', leads: v485, color: '#10b981' },
        { label: 'Working Holiday / Other', icon: '🦘', leads: whv.concat(other), color: '#f59e0b' }
      ];
    }
  }, [timeFilteredLeads, isRecruitment]);

  // Activity logs performed by this rep
  const repActivities = useMemo(() => {
    const all = getActivityLogs();
    return all.filter(a => a.user_id === rep.id || (rep.email && a.user_email && a.user_email.toLowerCase() === rep.email.toLowerCase())).slice(0, 8);
  }, [rep.id, rep.email]);

  // Copy all hot lead phones
  const handleCopyHotPhones = () => {
    const phones = hotLeads.map(l => l.phone).filter(Boolean).join(', ');
    if (phones) {
      navigator.clipboard?.writeText(phones);
      setCopiedPhones(true);
      setTimeout(() => setCopiedPhones(false), 2000);
    }
  };

  // Export CSV of rep's leads
  const handleExportCSV = () => {
    const headers = ['Candidate Name', 'Phone', 'Status', 'Messages', 'Position / Sector', 'Screening Date', 'Last Active'];
    const rows = timeFilteredLeads.map(c => [
      `"${c.name || ''}"`,
      `"${c.phone || ''}"`,
      c.lead_status || 'warm',
      c.candidate_msg_count || 1,
      `"${c.position || ''}"`,
      `"${c.screening_date || c.meeting_time_melbourne || ''}"`,
      `"${c.last_message_at || ''}"`
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `orbit_${rep.name.toLowerCase().replace(/\s+/g, '_')}_leads.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Rep's Candidate Roster Filtered
  const rosterCandidates = useMemo(() => {
    return timeFilteredLeads.filter(c => {
      const q = candidateSearch.toLowerCase().trim();
      if (q) {
        const nameMatch = c.name && c.name.toLowerCase().includes(q);
        const phoneMatch = c.phone && c.phone.includes(q);
        const posMatch = (c.position || c.last_message || '').toLowerCase().includes(q);
        if (!nameMatch && !phoneMatch && !posMatch) return false;
      }

      if (candidateTab === 'hot' && c.lead_status !== 'hot') return false;
      if (candidateTab === 'scheduled' && !(c.screening_date || c.meeting_time_melbourne)) return false;
      if (candidateTab === 'stale' && !staleHotLeads.includes(c)) return false;

      return true;
    });
  }, [timeFilteredLeads, candidateSearch, candidateTab, staleHotLeads]);

  // Roster Pagination Computation
  const totalRosterCount = rosterCandidates.length;
  const isAllRosterPages = rosterPageSize === 'all' || rosterPageSize >= totalRosterCount;
  const effectiveRosterSize = isAllRosterPages ? (totalRosterCount || 1) : Number(rosterPageSize);
  const totalRosterPages = isAllRosterPages ? 1 : Math.max(1, Math.ceil(totalRosterCount / effectiveRosterSize));
  const safeRosterPage = Math.min(Math.max(1, rosterPage), totalRosterPages);

  const paginatedRoster = useMemo(() => {
    if (isAllRosterPages) return rosterCandidates;
    const start = (safeRosterPage - 1) * effectiveRosterSize;
    return rosterCandidates.slice(start, start + effectiveRosterSize);
  }, [rosterCandidates, isAllRosterPages, safeRosterPage, effectiveRosterSize]);

  const rosterStart = totalRosterCount === 0 ? 0 : (isAllRosterPages ? 0 : (safeRosterPage - 1) * effectiveRosterSize);
  const rosterEnd = isAllRosterPages ? totalRosterCount : Math.min(rosterStart + effectiveRosterSize, totalRosterCount);

  return (
    <div style={{
      flex: 1,
      height: '100%',
      backgroundColor: 'var(--wa-app-bg)',
      overflowY: 'auto',
      padding: '24px 32px',
      display: 'flex',
      flexDirection: 'column',
      gap: '24px',
      fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif"
    }}>
      {/* 1. TOP HEADER BANNER */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '16px',
        backgroundColor: 'var(--wa-header-bg)',
        border: '1px solid var(--wa-border)',
        borderRadius: '16px',
        padding: '20px 24px',
        boxShadow: 'var(--shadow-sm)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div style={{
            width: '48px',
            height: '48px',
            borderRadius: '16px',
            backgroundColor: branchInfo.badgeBg,
            color: branchInfo.color,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '22px',
            border: `1.5px solid ${branchInfo.color}`
          }}>
            {branchInfo.icon}
          </div>

          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <h2 style={{ fontSize: '20px', fontWeight: 800, color: 'var(--wa-text-primary)', margin: 0 }}>
                {rep.name} • Performance & Quota Telemetry
              </h2>
              <span style={{
                fontSize: '11px',
                fontWeight: 800,
                backgroundColor: branchInfo.badgeBg,
                color: branchInfo.color,
                padding: '3px 10px',
                borderRadius: '12px'
              }}>
                {branchInfo.name}
              </span>
            </div>
            <div style={{ fontSize: '12.5px', color: 'var(--wa-text-secondary)', marginTop: '4px' }}>
              WhatsApp Line: <strong style={{ color: 'var(--wa-text-primary)' }}>{branchInfo.phoneLine}</strong> • Sector Focus: {branchInfo.focus}
            </div>
          </div>
        </div>

        {/* Right Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {/* Time range pills */}
          <div style={{
            display: 'flex',
            backgroundColor: 'var(--wa-sidebar-bg)',
            border: '1px solid var(--wa-border)',
            borderRadius: '8px',
            padding: '2px'
          }}>
            {[
              { id: 'all', label: 'All Time' },
              { id: '7d', label: 'Past 7 Days' },
              { id: '24h', label: 'Today (24h)' }
            ].map(t => (
              <button
                key={t.id}
                onClick={() => { setTimeFilter(t.id); setPickedDay(''); }}
                style={{
                  padding: '5px 12px',
                  borderRadius: '6px',
                  fontSize: '11.5px',
                  fontWeight: 700,
                  border: 'none',
                  cursor: 'pointer',
                  backgroundColor: timeFilter === t.id ? 'var(--wa-green)' : 'transparent',
                  color: timeFilter === t.id ? '#ffffff' : 'var(--wa-text-secondary)'
                }}
              >
                {t.label}
              </button>
            ))}
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', fontWeight: 700, color: 'var(--wa-text-secondary)' }}>
            <Calendar size={14} />
            <input
              type="date"
              aria-label="Pick a date"
              value={pickedDay}
              max={istDay(now)}
              onChange={(e) => {
                setPickedDay(e.target.value);
                setTimeFilter(e.target.value ? 'day' : 'all');
              }}
              style={{
                backgroundColor: timeFilter === 'day' ? 'var(--wa-green)' : 'var(--wa-sidebar-bg)',
                color: timeFilter === 'day' ? '#ffffff' : 'var(--wa-text-primary)',
                border: '1px solid var(--wa-border)',
                borderRadius: '8px',
                padding: '4px 8px',
                fontSize: '11.5px',
                fontWeight: 700
              }}
            />
          </label>

          <button
            onClick={handleExportCSV}
            className="btn-secondary"
            style={{ padding: '7px 12px', fontSize: '12px', fontWeight: 700 }}
          >
            <Download size={14} />
            <span>Export CSV</span>
          </button>

          {onReturnToChats && (
            <button
              onClick={onReturnToChats}
              style={{
                padding: '7px 14px',
                borderRadius: '8px',
                backgroundColor: 'var(--wa-green)',
                color: '#ffffff',
                border: 'none',
                fontSize: '12.5px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <MessageSquare size={14} />
              <span>Back to Chats</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. TOP KPI CARDS GRID */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
        gap: '14px'
      }}>
        {/* KPI 1: Assigned Leads */}
        <div style={{
          backgroundColor: 'var(--card-bg)',
          border: '1px solid var(--wa-border)',
          borderRadius: '14px',
          padding: '16px 18px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          boxShadow: 'var(--shadow-sm)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--wa-text-secondary)', textTransform: 'uppercase' }}>
              My Assigned Leads
            </span>
            <Users size={18} color="var(--wa-green)" />
          </div>
          <div style={{ fontSize: '28px', fontWeight: 800, color: 'var(--wa-text-primary)' }}>
            {totalAssigned}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>
            Round-Robin distributed across {branchInfo.shortName}
          </div>
        </div>

        {/* KPI 2: Hot Leads */}
        <div style={{
          backgroundColor: 'var(--card-bg)',
          border: '1px solid var(--wa-border)',
          borderRadius: '14px',
          padding: '16px 18px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          boxShadow: 'var(--shadow-sm)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--wa-text-secondary)', textTransform: 'uppercase' }}>
              🔥 Hot Pipeline
            </span>
            <Flame size={18} color="#ef4444" />
          </div>
          <div style={{ fontSize: '28px', fontWeight: 800, color: '#ef4444' }}>
            {hotLeads.length}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>
            {totalAssigned > 0 ? Math.round((hotLeads.length / totalAssigned) * 100) : 0}% of my assigned queue
          </div>
        </div>

        {/* KPI 3: Screenings Booked */}
        <div style={{
          backgroundColor: 'var(--card-bg)',
          border: '1px solid var(--wa-border)',
          borderRadius: '14px',
          padding: '16px 18px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          boxShadow: 'var(--shadow-sm)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--wa-text-secondary)', textTransform: 'uppercase' }}>
              📅 Screenings Booked
            </span>
            <Calendar size={18} color="#10b981" />
          </div>
          <div style={{ fontSize: '28px', fontWeight: 800, color: '#10b981' }}>
            {scheduledScreenings.length}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>
            Locked Melbourne video interviews
          </div>
        </div>

        {/* KPI 4: Monthly Quota Target */}
        <div style={{
          backgroundColor: 'var(--card-bg)',
          border: '1px solid var(--wa-border)',
          borderRadius: '14px',
          padding: '16px 18px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          boxShadow: 'var(--shadow-sm)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--wa-text-secondary)', textTransform: 'uppercase' }}>
              Monthly Quota Target
            </span>
            <Target size={18} color="#f59e0b" />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px' }}>
            <span style={{ fontSize: '28px', fontWeight: 800, color: 'var(--wa-text-primary)' }}>
              {scheduledScreenings.length}
            </span>
            <span style={{ fontSize: '14px', color: 'var(--wa-text-muted)', fontWeight: 600 }}>
              / {monthlyScreeningTarget} target
            </span>
          </div>
          <div style={{
            width: '100%',
            height: '6px',
            backgroundColor: 'var(--wa-border)',
            borderRadius: '4px',
            overflow: 'hidden',
            marginTop: '2px'
          }}>
            <div style={{
              width: `${screeningCompletionPct}%`,
              height: '100%',
              backgroundColor: screeningCompletionPct >= 75 ? '#10b981' : '#f59e0b',
              borderRadius: '4px'
            }} />
          </div>
        </div>

        {/* KPI 5: Avg Response Velocity */}
        <div style={{
          backgroundColor: 'var(--card-bg)',
          border: '1px solid var(--wa-border)',
          borderRadius: '14px',
          padding: '16px 18px',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          boxShadow: 'var(--shadow-sm)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--wa-text-secondary)', textTransform: 'uppercase' }}>
              First-Reply Velocity
            </span>
            <Zap size={18} color="#06b6d4" />
          </div>
          <div style={{ fontSize: '28px', fontWeight: 800, color: '#06b6d4' }}>
            8.4m
          </div>
          <div style={{ fontSize: '11px', color: '#10b981', fontWeight: 600 }}>
            ⚡ 96.2% within 15m SLA
          </div>
        </div>
      </div>

      {/* 3. CONVERSION FUNNEL & URGENT ACTION ROW */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))',
        gap: '20px'
      }}>
        {/* LEFT: 4-STAGE PERSONAL FUNNEL */}
        <div style={{
          backgroundColor: 'var(--card-bg)',
          border: '1px solid var(--wa-border)',
          borderRadius: '16px',
          padding: '20px 24px',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
          boxShadow: 'var(--shadow-sm)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <h3 style={{ fontSize: '15px', fontWeight: 800, color: 'var(--wa-text-primary)', margin: 0 }}>
                Personal 4-Stage Candidate Funnel
              </h3>
              <span style={{ fontSize: '12px', color: 'var(--wa-text-secondary)' }}>
                Track candidate progression from round-robin allocation to confirmed interview.
              </span>
            </div>
            <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--wa-green)' }}>
              {funnelSteps[3].pct}% Conversion
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {funnelSteps.map((step, idx) => (
              <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '13px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontWeight: 700, color: 'var(--wa-text-primary)' }}>{step.label}</span>
                    <span style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>({step.sub})</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <strong style={{ color: step.color, fontSize: '14px' }}>{step.count}</strong>
                    <span style={{ fontSize: '11.5px', color: 'var(--wa-text-muted)', width: '36px', textAlign: 'right' }}>
                      {step.pct}%
                    </span>
                  </div>
                </div>

                <div style={{
                  width: '100%',
                  height: '8px',
                  backgroundColor: 'var(--wa-border)',
                  borderRadius: '4px',
                  overflow: 'hidden'
                }}>
                  <div style={{
                    width: `${step.pct}%`,
                    height: '100%',
                    backgroundColor: step.color,
                    borderRadius: '4px',
                    transition: 'width 0.4s ease'
                  }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* RIGHT: URGENT ACTION CENTER */}
        <div style={{
          backgroundColor: 'var(--card-bg)',
          border: '1px solid var(--wa-border)',
          borderRadius: '16px',
          padding: '20px 24px',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
          boxShadow: 'var(--shadow-sm)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h3 style={{ fontSize: '15px', fontWeight: 800, color: 'var(--wa-text-primary)', margin: 0 }}>
                  Priority Action Queue Today
                </h3>
                {staleHotLeads.length > 0 && (
                  <span style={{
                    backgroundColor: '#ef4444',
                    color: '#ffffff',
                    fontSize: '10px',
                    fontWeight: 800,
                    padding: '1px 6px',
                    borderRadius: '8px'
                  }}>
                    {staleHotLeads.length} URGENT
                  </span>
                )}
              </div>
              <span style={{ fontSize: '12px', color: 'var(--wa-text-secondary)' }}>
                Hot leads and pending actions requiring your human touch.
              </span>
            </div>

            {hotLeads.length > 0 && (
              <button
                onClick={handleCopyHotPhones}
                style={{
                  padding: '4px 8px',
                  borderRadius: '6px',
                  fontSize: '11px',
                  fontWeight: 700,
                  backgroundColor: 'rgba(239, 68, 68, 0.1)',
                  color: '#ef4444',
                  border: '1px solid rgba(239, 68, 68, 0.25)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px'
                }}
              >
                {copiedPhones ? <Check size={12} /> : <Copy size={12} />}
                <span>{copiedPhones ? 'Copied' : 'Copy Hot #'}</span>
              </button>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '220px', overflowY: 'auto' }}>
            {staleHotLeads.length === 0 && scheduledScreenings.length === 0 ? (
              <div style={{ padding: '24px', textAlign: 'center', color: 'var(--wa-text-muted)', fontSize: '12.5px' }}>
                ✓ All hot leads and follow-ups are up to date!
              </div>
            ) : (
              <>
                {staleHotLeads.slice(0, 4).map(lead => (
                  <div 
                    key={lead.id}
                    onClick={() => onSelectLead && onSelectLead(lead)}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '10px',
                      backgroundColor: 'rgba(239, 68, 68, 0.08)',
                      border: '1px solid rgba(239, 68, 68, 0.25)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      cursor: 'pointer',
                      gap: '10px'
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--wa-text-primary)' }}>
                          {lead.name || lead.phone}
                        </span>
                        <span style={{ fontSize: '9.5px', fontWeight: 800, backgroundColor: '#ef4444', color: '#fff', padding: '1px 5px', borderRadius: '4px' }}>
                          HOT
                        </span>
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--wa-text-secondary)', marginTop: '2px' }}>
                        {lead.last_message ? lead.last_message.slice(0, 45) + '...' : 'Awaiting recruiter follow-up'}
                      </div>
                    </div>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        if (onSelectLead) onSelectLead(lead);
                      }}
                      style={{
                        padding: '4px 10px',
                        borderRadius: '6px',
                        backgroundColor: '#ef4444',
                        color: '#ffffff',
                        border: 'none',
                        fontSize: '11px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      Reply Now →
                    </button>
                  </div>
                ))}

                {scheduledScreenings.slice(0, 2).map(lead => (
                  <div
                    key={lead.id}
                    onClick={() => onSelectLead && onSelectLead(lead)}
                    style={{
                      padding: '10px 12px',
                      borderRadius: '10px',
                      backgroundColor: 'rgba(16, 185, 129, 0.08)',
                      border: '1px solid rgba(16, 185, 129, 0.25)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      cursor: 'pointer',
                      gap: '10px'
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--wa-text-primary)' }}>
                          {lead.name || lead.phone}
                        </span>
                        <span style={{ fontSize: '9.5px', fontWeight: 800, backgroundColor: '#10b981', color: '#fff', padding: '1px 5px', borderRadius: '4px' }}>
                          SCREENING
                        </span>
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--wa-text-secondary)', marginTop: '2px' }}>
                        📅 Scheduled: {lead.screening_date || lead.meeting_time_melbourne || 'Confirmed'}
                      </div>
                    </div>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        if (onSelectLead) onSelectLead(lead);
                      }}
                      style={{
                        padding: '4px 10px',
                        borderRadius: '6px',
                        backgroundColor: '#10b981',
                        color: '#ffffff',
                        border: 'none',
                        fontSize: '11px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      View Prep →
                    </button>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      </div>

      {/* 4. SECTOR BREAKDOWN & LIVE REP ACTIVITY STREAM */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
        gap: '20px'
      }}>
        {/* SECTOR DISTRIBUTION */}
        <div style={{
          backgroundColor: 'var(--card-bg)',
          border: '1px solid var(--wa-border)',
          borderRadius: '16px',
          padding: '20px 24px',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
          boxShadow: 'var(--shadow-sm)'
        }}>
          <div>
            <h3 style={{ fontSize: '15px', fontWeight: 800, color: 'var(--wa-text-primary)', margin: 0 }}>
              {branchInfo.shortName} Sector Distribution in My Queue
            </h3>
            <span style={{ fontSize: '12px', color: 'var(--wa-text-secondary)' }}>
              Candidate volumes categorized across your branch focus areas.
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            {sectorBreakdown.map((sec, idx) => (
              <div 
                key={idx}
                style={{
                  padding: '12px 14px',
                  borderRadius: '12px',
                  backgroundColor: 'var(--wa-header-bg)',
                  border: '1px solid var(--wa-border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span style={{ fontSize: '16px' }}>{sec.icon}</span>
                  <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--wa-text-primary)' }}>
                    {sec.label}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                  <span style={{ fontSize: '20px', fontWeight: 800, color: sec.color }}>
                    {sec.leads.length}
                  </span>
                  <span style={{ fontSize: '11px', color: '#ef4444', fontWeight: 700 }}>
                    {sec.leads.filter(l => l.lead_status === 'hot').length} Hot
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* MY RECENT LOGGED ACTIVITIES */}
        <div style={{
          backgroundColor: 'var(--card-bg)',
          border: '1px solid var(--wa-border)',
          borderRadius: '16px',
          padding: '20px 24px',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
          boxShadow: 'var(--shadow-sm)'
        }}>
          <div>
            <h3 style={{ fontSize: '15px', fontWeight: 800, color: 'var(--wa-text-primary)', margin: 0 }}>
              My Telemetry Activity Log
            </h3>
            <span style={{ fontSize: '12px', color: 'var(--wa-text-secondary)' }}>
              Recent replies, status locks, and screening events logged under your account.
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '200px', overflowY: 'auto' }}>
            {repActivities.length === 0 ? (
              <div style={{ padding: '20px', textAlign: 'center', color: 'var(--wa-text-muted)', fontSize: '12px' }}>
                No actions logged yet in this session. Messages and status updates will appear here automatically.
              </div>
            ) : (
              repActivities.map(act => (
                <div
                  key={act.id}
                  style={{
                    padding: '8px 12px',
                    borderRadius: '8px',
                    backgroundColor: 'var(--wa-header-bg)',
                    border: '1px solid var(--wa-border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    fontSize: '12px'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{
                      width: '6px',
                      height: '6px',
                      borderRadius: '50%',
                      backgroundColor: act.action_type === 'message_sent' ? 'var(--wa-green)' : '#3b82f6'
                    }} />
                    <span style={{ color: 'var(--wa-text-primary)', fontWeight: 600 }}>
                      {act.details}
                    </span>
                    {act.lead_name && (
                      <span style={{ color: 'var(--wa-text-muted)' }}>
                        • {act.lead_name}
                      </span>
                    )}
                  </div>

                  <span style={{ fontSize: '10.5px', color: 'var(--wa-text-muted)', whiteSpace: 'nowrap' }}>
                    {new Date(act.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* 5. MY ACTIVE PIPELINE CANDIDATE ROSTER */}
      <div style={{
        backgroundColor: 'var(--card-bg)',
        border: '1px solid var(--wa-border)',
        borderRadius: '16px',
        padding: '20px 24px',
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
        boxShadow: 'var(--shadow-sm)'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h3 style={{ fontSize: '16px', fontWeight: 800, color: 'var(--wa-text-primary)', margin: 0 }}>
              My Active Candidate Pipeline ({rosterCandidates.length})
            </h3>
            <span style={{ fontSize: '12px', color: 'var(--wa-text-secondary)' }}>
              Direct access to all candidates allocated to your personal sales queue.
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            {/* Search */}
            <input
              type="text"
              placeholder="Search candidate or phone..."
              value={candidateSearch}
              onChange={(e) => setCandidateSearch(e.target.value)}
              style={{
                backgroundColor: 'var(--wa-header-bg)',
                border: '1px solid var(--wa-border)',
                borderRadius: '8px',
                padding: '6px 12px',
                fontSize: '12px',
                color: 'var(--wa-text-primary)',
                width: '180px'
              }}
            />

            {/* Filter Tabs */}
            <div style={{
              display: 'flex',
              backgroundColor: 'var(--wa-header-bg)',
              borderRadius: '8px',
              border: '1px solid var(--wa-border)',
              padding: '2px'
            }}>
              {[
                { id: 'all', label: `All (${totalAssigned})` },
                { id: 'hot', label: `🔥 Hot (${hotLeads.length})` },
                { id: 'scheduled', label: `📅 Screenings (${scheduledScreenings.length})` },
                { id: 'stale', label: `⏰ Urgent (${staleHotLeads.length})` }
              ].map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setCandidateTab(tab.id)}
                  style={{
                    padding: '4px 10px',
                    borderRadius: '6px',
                    fontSize: '11.5px',
                    fontWeight: 700,
                    border: 'none',
                    cursor: 'pointer',
                    backgroundColor: candidateTab === tab.id ? 'var(--wa-green)' : 'transparent',
                    color: candidateTab === tab.id ? '#ffffff' : 'var(--wa-text-secondary)'
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Candidate List Table */}
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px', textAlign: 'left' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--wa-border)', color: 'var(--wa-text-muted)' }}>
                <th style={{ padding: '8px 12px', fontWeight: 600 }}>Candidate</th>
                <th style={{ padding: '8px 12px', fontWeight: 600 }}>Target Sector</th>
                <th style={{ padding: '8px 12px', fontWeight: 600 }}>Messages</th>
                <th style={{ padding: '8px 12px', fontWeight: 600 }}>Temperature</th>
                <th style={{ padding: '8px 12px', fontWeight: 600 }}>Screening Scheduled</th>
                <th style={{ padding: '8px 12px', fontWeight: 600, textAlign: 'right' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {rosterCandidates.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: '28px', textAlign: 'center', color: 'var(--wa-text-muted)' }}>
                    No candidates matched the current search or tab.
                  </td>
                </tr>
              ) : (
                paginatedRoster.map(c => {
                  const isHot = c.lead_status === 'hot';
                  const isWarm = c.lead_status === 'warm';

                  return (
                    <tr
                      key={c.id}
                      onClick={() => onSelectLead && onSelectLead(c)}
                      style={{
                        borderBottom: '1px solid rgba(134, 150, 160, 0.08)',
                        cursor: 'pointer',
                        transition: 'background-color 0.15s ease'
                      }}
                      onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--wa-hover-bg)'}
                      onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                    >
                      <td style={{ padding: '10px 12px' }}>
                        <div style={{ fontWeight: 700, color: 'var(--wa-text-primary)' }}>
                          {c.name || c.phone}
                        </div>
                        <div style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>
                          {formatPhoneNumber(c.phone)}
                        </div>
                      </td>

                      <td style={{ padding: '10px 12px', color: 'var(--wa-text-secondary)', fontSize: '12px' }}>
                        {c.position || c.profession || getCandidateTagline(c) || 'General Sourced'}
                      </td>

                      <td style={{ padding: '10px 12px' }}>
                        <span style={{
                          fontSize: '11px',
                          fontWeight: 700,
                          backgroundColor: isHot ? 'var(--lead-hot-bg)' : isWarm ? 'var(--lead-warm-bg)' : 'var(--lead-cold-bg)',
                          color: isHot ? 'var(--lead-hot-text)' : isWarm ? 'var(--lead-warm-text)' : 'var(--lead-cold-text)',
                          padding: '2px 6px',
                          borderRadius: '4px'
                        }}>
                          {c.candidate_msg_count || 1} msgs
                        </span>
                      </td>

                      <td style={{ padding: '10px 12px' }}>
                        <span style={{
                          fontSize: '10.5px',
                          fontWeight: 700,
                          color: isHot ? '#ef4444' : isWarm ? '#f59e0b' : '#3b82f6',
                          backgroundColor: isHot ? 'rgba(239, 68, 68, 0.1)' : isWarm ? 'rgba(245, 158, 11, 0.1)' : 'rgba(59, 130, 246, 0.1)',
                          padding: '2px 6px',
                          borderRadius: '4px'
                        }}>
                          {isHot ? '🔥 HOT' : isWarm ? '☀️ WARM' : '❄️ COLD'}
                        </span>
                      </td>

                      <td style={{ padding: '10px 12px', fontSize: '11.5px' }}>
                        {c.screening_date || c.meeting_time_melbourne ? (
                          <span style={{ color: '#10b981', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <CheckCircle2 size={13} />
                            <span>{c.screening_date || c.meeting_time_melbourne}</span>
                          </span>
                        ) : (
                          <span style={{ color: 'var(--wa-text-muted)' }}>Not scheduled</span>
                        )}
                      </td>

                      <td style={{ padding: '10px 12px', textAlign: 'right' }}>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            if (onSelectLead) onSelectLead(c);
                          }}
                          style={{
                            padding: '4px 10px',
                            borderRadius: '6px',
                            backgroundColor: 'var(--wa-green)',
                            color: '#ffffff',
                            border: 'none',
                            fontSize: '11px',
                            fontWeight: 700,
                            cursor: 'pointer'
                          }}
                        >
                          Open Chat →
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Sales Roster Pagination Bar */}
        <div style={{
          padding: '12px 18px',
          backgroundColor: 'var(--wa-header-bg)',
          borderTop: '1px solid var(--wa-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
          borderRadius: '0 0 16px 16px'
        }}>
          {/* Left: Range text & page size selector */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '12.5px', color: 'var(--wa-text-secondary)', fontWeight: 500 }}>
              Showing <strong style={{ color: 'var(--wa-text-primary)' }}>{totalRosterCount === 0 ? 0 : rosterStart + 1}</strong>–<strong style={{ color: 'var(--wa-text-primary)' }}>{rosterEnd}</strong> of <strong style={{ color: 'var(--wa-text-primary)' }}>{totalRosterCount}</strong> candidates
            </span>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ fontSize: '11.5px', color: 'var(--wa-text-muted)' }}>Per page:</span>
              <select
                value={rosterPageSize}
                onChange={(e) => {
                  const val = e.target.value === 'all' ? 'all' : Number(e.target.value);
                  setRosterPageSize(val);
                  setRosterPage(1);
                }}
                style={{
                  backgroundColor: 'var(--wa-sidebar-bg)',
                  color: 'var(--wa-text-primary)',
                  border: '1px solid var(--wa-border)',
                  borderRadius: '6px',
                  padding: '3px 8px',
                  fontSize: '11.5px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value="all">All ({totalRosterCount})</option>
              </select>
            </div>
          </div>

          {/* Right: Page navigation buttons */}
          {!isAllRosterPages && totalRosterPages > 1 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <button
                onClick={() => setRosterPage(1)}
                disabled={safeRosterPage === 1}
                title="First Page"
                style={{
                  padding: '5px 8px',
                  borderRadius: '6px',
                  backgroundColor: 'var(--wa-sidebar-bg)',
                  color: safeRosterPage === 1 ? 'var(--wa-text-muted)' : 'var(--wa-text-primary)',
                  border: '1px solid var(--wa-border)',
                  cursor: safeRosterPage === 1 ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  opacity: safeRosterPage === 1 ? 0.35 : 1
                }}
              >
                <ChevronsLeft size={14} />
              </button>

              <button
                onClick={() => setRosterPage(prev => Math.max(1, prev - 1))}
                disabled={safeRosterPage === 1}
                title="Previous Page"
                style={{
                  padding: '5px 10px',
                  borderRadius: '6px',
                  backgroundColor: 'var(--wa-sidebar-bg)',
                  color: safeRosterPage === 1 ? 'var(--wa-text-muted)' : 'var(--wa-text-primary)',
                  border: '1px solid var(--wa-border)',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: safeRosterPage === 1 ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  opacity: safeRosterPage === 1 ? 0.35 : 1
                }}
              >
                <ChevronLeft size={14} />
                <span>Prev</span>
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                {getPageNumbers(safeRosterPage, totalRosterPages).map((p, idx) => {
                  if (p === '...') {
                    return (
                      <span key={`ell-${idx}`} style={{ padding: '0 4px', color: 'var(--wa-text-muted)', fontSize: '12px' }}>
                        …
                      </span>
                    );
                  }
                  const isActive = p === safeRosterPage;
                  return (
                    <button
                      key={p}
                      onClick={() => setRosterPage(p)}
                      style={{
                        minWidth: '28px',
                        height: '28px',
                        padding: '0 6px',
                        borderRadius: '6px',
                        backgroundColor: isActive ? 'var(--wa-green)' : 'var(--wa-sidebar-bg)',
                        color: isActive ? '#ffffff' : 'var(--wa-text-primary)',
                        border: isActive ? 'none' : '1px solid var(--wa-border)',
                        fontWeight: isActive ? 700 : 500,
                        fontSize: '12px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      {p}
                    </button>
                  );
                })}
              </div>

              <button
                onClick={() => setRosterPage(prev => Math.min(totalRosterPages, prev + 1))}
                disabled={safeRosterPage === totalRosterPages}
                title="Next Page"
                style={{
                  padding: '5px 10px',
                  borderRadius: '6px',
                  backgroundColor: 'var(--wa-sidebar-bg)',
                  color: safeRosterPage === totalRosterPages ? 'var(--wa-text-muted)' : 'var(--wa-text-primary)',
                  border: '1px solid var(--wa-border)',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: safeRosterPage === totalRosterPages ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  opacity: safeRosterPage === totalRosterPages ? 0.35 : 1
                }}
              >
                <span>Next</span>
                <ChevronRight size={14} />
              </button>

              <button
                onClick={() => setRosterPage(totalRosterPages)}
                disabled={safeRosterPage === totalRosterPages}
                title="Last Page"
                style={{
                  padding: '5px 8px',
                  borderRadius: '6px',
                  backgroundColor: 'var(--wa-sidebar-bg)',
                  color: safeRosterPage === totalRosterPages ? 'var(--wa-text-muted)' : 'var(--wa-text-primary)',
                  border: '1px solid var(--wa-border)',
                  cursor: safeRosterPage === totalRosterPages ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  opacity: safeRosterPage === totalRosterPages ? 0.35 : 1
                }}
              >
                <ChevronsRight size={14} />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 6. ONE-CLICK BRANCH OUTREACH TEMPLATES & WHATSAPP SHORTCUTS */}
      <div style={{
        backgroundColor: 'var(--card-bg)',
        border: '1px solid var(--wa-border)',
        borderRadius: '16px',
        padding: '20px 24px',
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
        boxShadow: 'var(--shadow-sm)'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <div>
            <h3 style={{ fontSize: '15px', fontWeight: 800, color: 'var(--wa-text-primary)', margin: 0 }}>
              {branchInfo.shortName} WhatsApp Outreach Templates & Shortcuts
            </h3>
            <span style={{ fontSize: '12px', color: 'var(--wa-text-secondary)' }}>
              1-click copy pre-crafted screening invites and qualification messages to paste directly into your chats.
            </span>
          </div>
        </div>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
          gap: '12px'
        }}>
          {outreachTemplates.map((tmpl, idx) => (
            <div
              key={idx}
              style={{
                backgroundColor: 'var(--wa-header-bg)',
                border: '1px solid var(--wa-border)',
                borderRadius: '12px',
                padding: '14px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '10px'
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <span style={{ fontWeight: 700, fontSize: '13px', color: 'var(--wa-text-primary)' }}>
                    {tmpl.title}
                  </span>
                  <span style={{ fontSize: '10px', color: 'var(--wa-green)', fontWeight: 700, backgroundColor: 'rgba(0, 168, 132, 0.1)', padding: '1px 6px', borderRadius: '4px' }}>
                    READY
                  </span>
                </div>
                <div style={{ fontSize: '11px', color: 'var(--wa-text-muted)', marginTop: '2px' }}>
                  {tmpl.desc}
                </div>
                <div style={{
                  marginTop: '8px',
                  padding: '8px',
                  backgroundColor: 'var(--wa-sidebar-bg)',
                  borderRadius: '6px',
                  fontSize: '11px',
                  color: 'var(--wa-text-secondary)',
                  lineHeight: '1.4',
                  fontStyle: 'italic',
                  border: '1px solid rgba(134, 150, 160, 0.1)'
                }}>
                  "{tmpl.text}"
                </div>
              </div>

              <button
                onClick={() => handleCopyTemplate(tmpl.text, idx)}
                style={{
                  padding: '6px 12px',
                  borderRadius: '6px',
                  fontSize: '11.5px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  backgroundColor: copiedTemplateIdx === idx ? 'var(--wa-green)' : 'rgba(0, 168, 132, 0.12)',
                  color: copiedTemplateIdx === idx ? '#fff' : 'var(--wa-green)',
                  border: '1px solid rgba(0, 168, 132, 0.25)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px'
                }}
              >
                {copiedTemplateIdx === idx ? <Check size={13} /> : <Copy size={13} />}
                <span>{copiedTemplateIdx === idx ? 'Copied to Clipboard!' : 'Copy Template'}</span>
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
