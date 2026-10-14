import React, { useState, useMemo, useEffect } from 'react';
import { 
  Users, 
  Flame, 
  Sun, 
  Snowflake, 
  AlertTriangle, 
  CheckCircle2, 
  TrendingUp, 
  Briefcase, 
  Download, 
  MessageSquare, 
  Search, 
  Filter,
  Clock,
  Globe,
  Phone,
  Calendar,
  Zap,
  Sparkles,
  ArrowUpRight,
  BarChart3,
  PieChart,
  Layers,
  Radio,
  CheckCircle,
  Copy,
  Check,
  X,
  ExternalLink,
  ChevronRight,
  ChevronLeft,
  ChevronsLeft,
  ChevronsRight,
  Eye,
  Activity,
  Award,
  ShieldCheck,
  RotateCcw,
  Bot,
  UserCheck,
  LogOut
} from 'lucide-react';
import { getCandidateTagline, formatPhoneNumber, parseTimestamp, formatMelbourneDate } from '../lib/formatters';
import { getCandidateCountryInfo, calculateMatchScore } from '../lib/aiCopilot';
import { BRANCHES, getTeamUsers, determineLeadBranch } from '../lib/teamAuth';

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

export default function AnalyticsView({ 
  conversations = [], 
  onSelectConversation,
  onLogout 
}) {
  // Filter & Search State
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); 
  // 'all' | 'hot' | 'warm' | 'cold' | 'handover' | 'active_hours' | 'scheduled' | 'stale_hot' | 'engaged'
  const [sectorFilter, setSectorFilter] = useState('all'); 
  // 'all' | 'toyota' | 'scania' | 'healthcare' | 'visas' | 'other'
  const [lineFilter, setLineFilter] = useState('all'); // 'all' | 'line1' | 'line2'
  const [branchFilter, setBranchFilter] = useState('all'); // 'all' | 'recruitment' | 'migration'
  const [repFilter, setRepFilter] = useState('all'); // 'all' | repId
  const [timeRange, setTimeRange] = useState('all'); // 'all' | '7d' | '24h'
  
  // Table Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50); // 25 | 50 | 100 | 'all'

  // Reset to page 1 whenever any filter or search changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, statusFilter, sectorFilter, lineFilter, branchFilter, repFilter, timeRange]);
  
  // UI & Drawer State
  const [selectedCandidateId, setSelectedCandidateId] = useState(null);
  const [copiedPhones, setCopiedPhones] = useState(false);

  const now = Date.now();

  // 1. Process candidate stats with enrichments
  const processedLeads = useMemo(() => {
    return conversations.map(c => {
      const countryInfo = getCandidateCountryInfo(c.phone, c.current_country);
      const sectorTag = getCandidateTagline(c);
      const msgCount = typeof c.candidate_msg_count === 'number' 
        ? c.candidate_msg_count 
        : (parseInt(c.candidate_msg_count || 0, 10) || 1);
      
      const hasScreening = Boolean(c.screening_date || c.meeting_time_melbourne);
      
      // Check if hot lead has been silent for > 24 hours
      const lastMsgTs = parseTimestamp(c.last_message_at);
      const isStaleHot = (c.lead_status === 'hot') && lastMsgTs && (now - lastMsgTs > 24 * 60 * 60 * 1000);
      
      // Calculate AI match score
      const matchData = calculateMatchScore(c);

      return {
        ...c,
        countryInfo,
        sectorTag,
        computedMsgCount: msgCount,
        hasScreening,
        isStaleHot,
        matchData
      };
    });
  }, [conversations, now]);

  // 2. Time-Range Filtered Baseline
  const timeFilteredLeads = useMemo(() => {
    if (timeRange === 'all') return processedLeads;
    return processedLeads.filter(c => {
      const ts = parseTimestamp(c.last_message_at || c.created_at);
      if (!ts) return false;
      const diff = now - ts;
      if (timeRange === '24h') return diff <= 24 * 60 * 60 * 1000;
      if (timeRange === '7d') return diff <= 7 * 24 * 60 * 60 * 1000;
      return true;
    });
  }, [processedLeads, timeRange, now]);

  // 3. Core Metric Calculations
  const totalLeads = timeFilteredLeads.length;
  const hotLeads = timeFilteredLeads.filter(c => c.lead_status === 'hot');
  const warmLeads = timeFilteredLeads.filter(c => c.lead_status === 'warm');
  const coldLeads = timeFilteredLeads.filter(c => c.lead_status === 'cold');
  const handoverLeads = timeFilteredLeads.filter(c => c.human_handover_required);
  const scheduledLeads = timeFilteredLeads.filter(c => c.hasScreening);
  const awakeNowLeads = timeFilteredLeads.filter(c => c.countryInfo?.isBusinessHours);
  const staleHotLeads = timeFilteredLeads.filter(c => c.isStaleHot);
  const engagedLeads = timeFilteredLeads.filter(c => c.computedMsgCount >= 2);
  const sourcedLeads = timeFilteredLeads.filter(c => c.ats_status && c.ats_status !== 'Sourced');

  // Average messages exchanged per lead
  const avgMessages = useMemo(() => {
    if (totalLeads === 0) return 0;
    const totalMsgs = timeFilteredLeads.reduce((acc, c) => acc + (c.computedMsgCount || 1), 0);
    return (totalMsgs / totalLeads).toFixed(1);
  }, [timeFilteredLeads, totalLeads]);

  // Funnel Steps
  const funnelSteps = [
    {
      id: 'step_inbound',
      label: '1. Inbound Inquiries',
      count: totalLeads,
      pct: 100,
      subtext: 'Total candidate WhatsApp chats',
      color: '#3b82f6',
      filterValue: 'all'
    },
    {
      id: 'step_engaged',
      label: '2. Active Dialogue',
      count: engagedLeads.length,
      pct: totalLeads > 0 ? Math.round((engagedLeads.length / totalLeads) * 100) : 0,
      subtext: '2+ candidate messages exchanged',
      color: '#06b6d4',
      filterValue: 'engaged'
    },
    {
      id: 'step_hot',
      label: '3. Hot Qualified',
      count: hotLeads.length,
      pct: totalLeads > 0 ? Math.round((hotLeads.length / totalLeads) * 100) : 0,
      subtext: '5+ messages (high intent)',
      color: '#ef4444',
      filterValue: 'hot'
    },
    {
      id: 'step_scheduled',
      label: '4. Screening Booked',
      count: scheduledLeads.length,
      pct: totalLeads > 0 ? Math.round((scheduledLeads.length / totalLeads) * 100) : 0,
      subtext: 'Meeting scheduled (Melbourne)',
      color: '#10b981',
      filterValue: 'scheduled'
    },
    {
      id: 'step_ats',
      label: '5. Advanced in ATS',
      count: sourcedLeads.length,
      pct: totalLeads > 0 ? Math.round((sourcedLeads.length / totalLeads) * 100) : 0,
      subtext: 'Shortlisted / Screened / Submitted',
      color: '#8b5cf6',
      filterValue: 'all'
    }
  ];

  // Sector Breakdown
  const sectorCategories = useMemo(() => {
    const categories = {
      toyota: { label: 'Toyota Heavy Vehicle Technicians', icon: '🔧', leads: [], hot: 0 },
      scania: { label: 'Scania Heavy Vehicle Technicians', icon: '🚛', leads: [], hot: 0 },
      healthcare: { label: 'Healthcare & Clinical Specialists', icon: '🏥', leads: [], hot: 0 },
      visas: { label: 'Australian Visas & Working Holiday', icon: '🦘', leads: [], hot: 0 },
      other: { label: 'General / Unassigned Applicants', icon: '📄', leads: [], hot: 0 }
    };

    timeFilteredLeads.forEach(lead => {
      const tag = lead.sectorTag.toLowerCase();
      let key = 'other';
      if (tag.includes('toyota')) key = 'toyota';
      else if (tag.includes('scania')) key = 'scania';
      else if (
        tag.includes('speech') || 
        tag.includes('therap') || 
        tag.includes('podiatr') || 
        tag.includes('health') || 
        tag.includes('medic')
      ) key = 'healthcare';
      else if (
        tag.includes('holiday') || 
        tag.includes('189') || 
        tag.includes('190') || 
        tag.includes('485') || 
        tag.includes('visa')
      ) key = 'visas';

      categories[key].leads.push(lead);
      if (lead.lead_status === 'hot') categories[key].hot += 1;
    });

    return categories;
  }, [timeFilteredLeads]);

  // Country Breakdown
  const countryCounts = useMemo(() => {
    const map = {};
    timeFilteredLeads.forEach(lead => {
      const c = lead.countryInfo?.name || 'International';
      const flag = lead.countryInfo?.flag || '🌏';
      if (!map[c]) {
        map[c] = { name: c, flag, count: 0, awakeCount: 0, hotCount: 0 };
      }
      map[c].count += 1;
      if (lead.countryInfo?.isBusinessHours) map[c].awakeCount += 1;
      if (lead.lead_status === 'hot') map[c].hotCount += 1;
    });
    return Object.values(map).sort((a, b) => b.count - a.count);
  }, [timeFilteredLeads]);

  // Dual Line Telemetry (Line 1 = Recruitment / Line 2 = Migration)
  const lineStats = useMemo(() => {
    const line1 = timeFilteredLeads.filter(c => c.business_phone_number_id === '1332437583293252' || (!c.business_phone_number_id && determineLeadBranch(c) === 'recruitment'));
    const line2 = timeFilteredLeads.filter(c => c.business_phone_number_id === '1326541553874195' || (!c.business_phone_number_id && determineLeadBranch(c) === 'migration'));
    return {
      line1: {
        number: '+61 420 746 737',
        label: 'Recruitment Branch (Toyota, Scania & Healthcare)',
        total: line1.length,
        hot: line1.filter(c => c.lead_status === 'hot').length,
        handover: line1.filter(c => c.human_handover_required).length
      },
      line2: {
        number: '+61 424 035 081',
        label: 'Migration Branch (Australian Visas)',
        total: line2.length,
        hot: line2.filter(c => c.lead_status === 'hot').length,
        handover: line2.filter(c => c.human_handover_required).length
      }
    };
  }, [timeFilteredLeads]);

  const recruitmentRepsList = useMemo(() => {
    return getTeamUsers().filter(u => u.role === 'sales' && u.branch === 'recruitment' && u.status === 'approved');
  }, []);

  const migrationRepsList = useMemo(() => {
    return getTeamUsers().filter(u => u.role === 'sales' && u.branch === 'migration' && u.status === 'approved');
  }, []);

  // Branch Specific Metrics & Dual-Branch Head-to-Head Comparison
  const recruitmentBranchLeads = useMemo(() => {
    return timeFilteredLeads.filter(c => determineLeadBranch(c) === 'recruitment');
  }, [timeFilteredLeads]);

  const migrationBranchLeads = useMemo(() => {
    return timeFilteredLeads.filter(c => determineLeadBranch(c) === 'migration');
  }, [timeFilteredLeads]);

  const branchComparison = useMemo(() => {
    const recHot = recruitmentBranchLeads.filter(c => c.lead_status === 'hot').length;
    const recScheduled = recruitmentBranchLeads.filter(c => c.hasScreening).length;
    const recHandover = recruitmentBranchLeads.filter(c => c.human_handover_required).length;
    const recConvRate = recruitmentBranchLeads.length > 0 ? Math.round((recHot / recruitmentBranchLeads.length) * 100) : 0;

    const migHot = migrationBranchLeads.filter(c => c.lead_status === 'hot').length;
    const migScheduled = migrationBranchLeads.filter(c => c.hasScreening).length;
    const migHandover = migrationBranchLeads.filter(c => c.human_handover_required).length;
    const migConvRate = migrationBranchLeads.length > 0 ? Math.round((migHot / migrationBranchLeads.length) * 100) : 0;

    return {
      recruitment: {
        total: recruitmentBranchLeads.length,
        hot: recHot,
        scheduled: recScheduled,
        handover: recHandover,
        convRate: recConvRate,
        pctOfTotal: totalLeads > 0 ? Math.round((recruitmentBranchLeads.length / totalLeads) * 100) : 0
      },
      migration: {
        total: migrationBranchLeads.length,
        hot: migHot,
        scheduled: migScheduled,
        handover: migHandover,
        convRate: migConvRate,
        pctOfTotal: totalLeads > 0 ? Math.round((migrationBranchLeads.length / totalLeads) * 100) : 0
      }
    };
  }, [recruitmentBranchLeads, migrationBranchLeads, totalLeads]);

  // Live Sales Team Rep Telemetry & Capacity Data
  const teamUsers = useMemo(() => {
    return getTeamUsers().filter(u => u.role === 'sales' && u.status === 'approved');
  }, []);

  const repLeaderboard = useMemo(() => {
    return teamUsers.map(rep => {
      const repLeads = timeFilteredLeads.filter(c => 
        c.assigned_to_user_id === rep.id || 
        (rep.email && c.assigned_to_email && c.assigned_to_email.toLowerCase() === rep.email.toLowerCase()) ||
        (rep.name && c.assigned_to_name && c.assigned_to_name.toLowerCase() === rep.name.toLowerCase())
      );
      const hotCount = repLeads.filter(c => c.lead_status === 'hot').length;
      const scheduledCount = repLeads.filter(c => c.hasScreening).length;
      const convRate = repLeads.length > 0 ? Math.round((hotCount / repLeads.length) * 100) : 0;
      return {
        rep,
        total: repLeads.length,
        hot: hotCount,
        scheduled: scheduledCount,
        convRate,
        branchInfo: BRANCHES[rep.branch] || BRANCHES.recruitment
      };
    }).sort((a, b) => b.hot - a.hot || b.total - a.total);
  }, [teamUsers, timeFilteredLeads]);

  // Filter Master Table
  const filteredLeads = useMemo(() => {
    return timeFilteredLeads.filter(lead => {
      // Search
      const query = searchTerm.toLowerCase().trim();
      if (query) {
        const nameMatch = lead.name && lead.name.toLowerCase().includes(query);
        const phoneMatch = lead.phone && lead.phone.includes(query);
        const sectorMatch = lead.sectorTag && lead.sectorTag.toLowerCase().includes(query);
        const countryMatch = lead.countryInfo?.name && lead.countryInfo.name.toLowerCase().includes(query);
        const cityMatch = lead.current_city && lead.current_city.toLowerCase().includes(query);
        const repMatch = lead.assigned_to_name && lead.assigned_to_name.toLowerCase().includes(query);
        if (!nameMatch && !phoneMatch && !sectorMatch && !countryMatch && !cityMatch && !repMatch) {
          return false;
        }
      }

      // Branch Filter
      if (branchFilter !== 'all') {
        const b = determineLeadBranch(lead);
        if (b !== branchFilter) return false;
      }

      // Rep Filter
      if (repFilter !== 'all') {
        const isRepMatch = lead.assigned_to_user_id === repFilter ||
          (lead.assigned_to_name && lead.assigned_to_name === repFilter) ||
          (lead.assigned_to_email && lead.assigned_to_email === repFilter);
        if (!isRepMatch) return false;
      }

      // Status
      if (statusFilter === 'hot' && lead.lead_status !== 'hot') return false;
      if (statusFilter === 'warm' && lead.lead_status !== 'warm') return false;
      if (statusFilter === 'cold' && lead.lead_status !== 'cold') return false;
      if (statusFilter === 'handover' && !lead.human_handover_required) return false;
      if (statusFilter === 'active_hours' && !lead.countryInfo?.isBusinessHours) return false;
      if (statusFilter === 'scheduled' && !lead.hasScreening) return false;
      if (statusFilter === 'engaged' && lead.computedMsgCount < 2) return false;
      if (statusFilter === 'stale_hot' && !lead.isStaleHot) return false;

      // Sector
      if (sectorFilter !== 'all') {
        const tag = lead.sectorTag.toLowerCase();
        if (sectorFilter === 'toyota' && !tag.includes('toyota')) return false;
        if (sectorFilter === 'scania' && !tag.includes('scania')) return false;
        if (sectorFilter === 'healthcare' && !(
          tag.includes('speech') || tag.includes('therap') || tag.includes('podiatr') || tag.includes('health')
        )) return false;
        if (sectorFilter === 'visas' && !(
          tag.includes('holiday') || tag.includes('189') || tag.includes('190') || tag.includes('485') || tag.includes('visa')
        )) return false;
        if (sectorFilter === 'other' && (
          tag.includes('toyota') || tag.includes('scania') || tag.includes('speech') || tag.includes('therap') || 
          tag.includes('podiatr') || tag.includes('health') || tag.includes('holiday') || tag.includes('189') || 
          tag.includes('190') || tag.includes('485') || tag.includes('visa')
        )) return false;
      }

      // WhatsApp Line
      if (lineFilter !== 'all') {
        if (lineFilter === 'line1' && lead.business_phone_number_id !== '1326541553874195') return false;
        if (lineFilter === 'line2' && lead.business_phone_number_id === '1326541553874195') return false;
      }

      return true;
    });
  }, [timeFilteredLeads, searchTerm, statusFilter, sectorFilter, lineFilter, branchFilter, repFilter]);

  // Master Table Pagination Computation
  const totalLeadsCount = filteredLeads.length;
  const isAllPages = pageSize === 'all' || pageSize >= totalLeadsCount;
  const effectivePageSize = isAllPages ? (totalLeadsCount || 1) : Number(pageSize);
  const totalPages = isAllPages ? 1 : Math.max(1, Math.ceil(totalLeadsCount / effectivePageSize));
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);

  const paginatedLeads = useMemo(() => {
    if (isAllPages) return filteredLeads;
    const start = (safeCurrentPage - 1) * effectivePageSize;
    return filteredLeads.slice(start, start + effectivePageSize);
  }, [filteredLeads, isAllPages, safeCurrentPage, effectivePageSize]);

  const startIndex = totalLeadsCount === 0 ? 0 : (isAllPages ? 0 : (safeCurrentPage - 1) * effectivePageSize);
  const endIndex = isAllPages ? totalLeadsCount : Math.min(startIndex + effectivePageSize, totalLeadsCount);

  const handlePageChange = (newPage) => {
    setCurrentPage(newPage);
    document.getElementById('analytics-master-table')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Selected candidate object for quick preview
  const activePreviewCandidate = useMemo(() => {
    if (!selectedCandidateId) return null;
    return processedLeads.find(c => c.id === selectedCandidateId) || null;
  }, [selectedCandidateId, processedLeads]);

  // Reset all filters
  const resetAllFilters = () => {
    setStatusFilter('all');
    setSectorFilter('all');
    setLineFilter('all');
    setBranchFilter('all');
    setRepFilter('all');
    setTimeRange('all');
    setSearchTerm('');
    setCurrentPage(1);
  };

  const hasActiveFilters = 
    statusFilter !== 'all' || 
    sectorFilter !== 'all' || 
    lineFilter !== 'all' || 
    branchFilter !== 'all' ||
    repFilter !== 'all' ||
    timeRange !== 'all' || 
    searchTerm.trim() !== '';

  // Copy phone numbers to clipboard
  const handleCopyPhones = () => {
    const phones = filteredLeads.map(l => l.phone).filter(Boolean).join(', ');
    navigator.clipboard?.writeText(phones);
    setCopiedPhones(true);
    setTimeout(() => setCopiedPhones(false), 2000);
  };

  // Export CSV
  const exportToCSV = () => {
    const headers = [
      'Candidate Name',
      'Phone Number',
      'Branch',
      'Assigned Sales Rep',
      'Country',
      'Target Sector / Role',
      'Candidate Messages Exchanged',
      'Lead Temperature',
      'Human Handover Required',
      'ATS Status',
      'Screening Scheduled Time',
      'WhatsApp Line'
    ];

    const rows = filteredLeads.map(c => {
      const b = determineLeadBranch(c);
      return [
        `"${c.name || ''}"`,
        `"${c.phone || ''}"`,
        `"${BRANCHES[b]?.shortName || b}"`,
        `"${c.assigned_to_name || 'Unassigned'}"`,
        `"${c.countryInfo?.name || ''}"`,
        `"${c.sectorTag || ''}"`,
        c.computedMsgCount,
        c.lead_status || 'cold',
        c.human_handover_required ? 'YES' : 'NO',
        `"${c.ats_status || 'Sourced'}"`,
        `"${c.meeting_time_melbourne || c.screening_date || ''}"`,
        c.business_phone_number_id === '1326541553874195' ? '+61 424 035 081' : '+61 420 746 737'
      ];
    });

    const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `orbit_admin_telemetry_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Human-readable labels for active filter pills
  const getStatusLabel = (filterVal) => {
    switch(filterVal) {
      case 'hot': return '🔥 Hot Leads (5+ Msgs)';
      case 'warm': return '☀️ Warm Leads (2-4 Msgs)';
      case 'cold': return '❄️ Cold Leads (1 Msg)';
      case 'handover': return '⚠️ Human Handover Needed';
      case 'scheduled': return '📅 Screening Calls Booked';
      case 'active_hours': return '☀️ Awake / Active Hours';
      case 'stale_hot': return '⏰ Stale Hot Leads (>24h silent)';
      case 'engaged': return '💬 Engaged (2+ Msgs)';
      default: return filterVal;
    }
  };

  const getSectorLabel = (secVal) => {
    switch(secVal) {
      case 'toyota': return '🔧 Toyota Heavy Vehicle';
      case 'scania': return '🚛 Scania Heavy Vehicle';
      case 'healthcare': return '🏥 Healthcare Specialists';
      case 'visas': return '🦘 Visas & WHV';
      case 'other': return '📄 General / Unassigned';
      default: return secVal;
    }
  };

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
      position: 'relative'
    }}>
      {/* 1. Header Bar with Time Range Filters & Quick Actions */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        flexWrap: 'wrap',
        gap: '16px'
      }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '22px' }}>⚡</span>
            <h1 style={{ fontSize: '23px', fontWeight: 700, color: 'var(--wa-text-primary)', margin: 0 }}>
              Recruitment Command & Operations Telemetry
            </h1>
            <span style={{
              fontSize: '11px',
              backgroundColor: 'rgba(0, 168, 132, 0.15)',
              color: 'var(--wa-green)',
              padding: '2px 8px',
              borderRadius: '12px',
              fontWeight: 700
            }}>
              LIVE
            </span>
          </div>
          <p style={{ fontSize: '13px', color: 'var(--wa-text-secondary)', marginTop: '4px', margin: 0 }}>
            Live WhatsApp candidate engagement, dynamic lead grading (🔥 5+ / ☀️ 2-4 / ❄️ 1), and international sourcing intelligence.
          </p>
        </div>

        {/* Time-Range Selector & Action Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          {/* Time Range Toggle with Visible Active Styling */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            backgroundColor: 'var(--wa-header-bg)',
            border: '1px solid var(--wa-border)',
            borderRadius: '10px',
            padding: '3px',
            gap: '2px'
          }}>
            {[
              { id: 'all', label: 'All Time' },
              { id: '7d', label: 'Past 7 Days' },
              { id: '24h', label: 'Last 24 Hours' }
            ].map(range => {
              const isActive = timeRange === range.id;
              return (
                <button
                  key={range.id}
                  onClick={() => setTimeRange(range.id)}
                  style={{
                    padding: '5px 12px',
                    borderRadius: '7px',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                    border: 'none',
                    backgroundColor: isActive ? 'var(--wa-green)' : 'transparent',
                    color: isActive ? '#ffffff' : 'var(--wa-text-secondary)',
                    boxShadow: isActive ? '0 2px 6px rgba(0, 168, 132, 0.3)' : 'none'
                  }}
                >
                  {range.label}
                </button>
              );
            })}
          </div>

          {/* Copy Phones Button */}
          <button
            onClick={handleCopyPhones}
            title="Copy candidate phone numbers from current filtered list"
            style={{
              padding: '8px 14px',
              borderRadius: '8px',
              backgroundColor: 'var(--wa-sidebar-bg)',
              border: '1px solid var(--wa-border)',
              color: 'var(--wa-text-primary)',
              fontSize: '12.5px',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              cursor: 'pointer'
            }}
          >
            {copiedPhones ? <Check size={15} color="var(--wa-green)" /> : <Copy size={15} />}
            <span>{copiedPhones ? 'Copied!' : 'Copy Numbers'}</span>
          </button>

          {/* Export CSV Button */}
          <button
            onClick={exportToCSV}
            style={{
              padding: '8px 16px',
              borderRadius: '8px',
              backgroundColor: 'var(--wa-sidebar-bg)',
              border: '1px solid var(--wa-border)',
              color: 'var(--wa-text-primary)',
              fontSize: '12.5px',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              cursor: 'pointer'
            }}
          >
            <Download size={15} />
            <span>Export CSV</span>
          </button>

          {/* Admin Logout Button */}
          {onLogout && (
            <button
              id="analytics-admin-logout-btn"
              onClick={onLogout}
              title="Log Out of Admin Command Center"
              className="hover-scale"
              style={{
                padding: '8px 16px',
                borderRadius: '8px',
                backgroundColor: 'rgba(239, 68, 68, 0.1)',
                border: '1.5px solid rgba(239, 68, 68, 0.35)',
                color: '#ef4444',
                fontSize: '12.5px',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                cursor: 'pointer',
                boxShadow: '0 2px 8px rgba(239, 68, 68, 0.15)'
              }}
            >
              <LogOut size={15} />
              <span>Log Out</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. Global "ACTIVE FILTERS BAR" (Crystal Clear Indicator of Selected Options) */}
      {hasActiveFilters && (
        <div style={{
          backgroundColor: 'rgba(0, 168, 132, 0.08)',
          border: '1.5px solid var(--wa-green)',
          borderRadius: '10px',
          padding: '10px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '10px',
          boxShadow: '0 2px 8px rgba(0, 168, 132, 0.12)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--wa-green)', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <Filter size={14} />
              <span>ACTIVE FILTERS APPLIED:</span>
            </span>

            {/* Status Filter Chip */}
            {statusFilter !== 'all' && (
              <span style={{
                backgroundColor: 'var(--wa-sidebar-bg)',
                color: 'var(--wa-text-primary)',
                fontSize: '12px',
                fontWeight: 600,
                padding: '3px 10px',
                borderRadius: '14px',
                border: '1px solid var(--wa-border)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}>
                <span>{getStatusLabel(statusFilter)}</span>
                <button 
                  onClick={() => setStatusFilter('all')}
                  style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--wa-text-muted)', fontSize: '12px', padding: 0 }}
                >
                  ✕
                </button>
              </span>
            )}

            {/* Sector Filter Chip */}
            {sectorFilter !== 'all' && (
              <span style={{
                backgroundColor: 'var(--wa-sidebar-bg)',
                color: 'var(--wa-text-primary)',
                fontSize: '12px',
                fontWeight: 600,
                padding: '3px 10px',
                borderRadius: '14px',
                border: '1px solid var(--wa-border)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}>
                <span>Sector: {getSectorLabel(sectorFilter)}</span>
                <button 
                  onClick={() => setSectorFilter('all')}
                  style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--wa-text-muted)', fontSize: '12px', padding: 0 }}
                >
                  ✕
                </button>
              </span>
            )}

            {/* Line Filter Chip */}
            {lineFilter !== 'all' && (
              <span style={{
                backgroundColor: 'var(--wa-sidebar-bg)',
                color: 'var(--wa-text-primary)',
                fontSize: '12px',
                fontWeight: 600,
                padding: '3px 10px',
                borderRadius: '14px',
                border: '1px solid var(--wa-border)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}>
                <span>WhatsApp Line: {lineFilter === 'line1' ? '+61 420 746 737 (Recruitment)' : '+61 424 035 081 (Migration)'}</span>
                <button 
                  onClick={() => setLineFilter('all')}
                  style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--wa-text-muted)', fontSize: '12px', padding: 0 }}
                >
                  ✕
                </button>
              </span>
            )}

            {/* Branch Filter Chip */}
            {branchFilter !== 'all' && (
              <span style={{
                backgroundColor: 'var(--wa-sidebar-bg)',
                color: 'var(--wa-text-primary)',
                fontSize: '12px',
                fontWeight: 600,
                padding: '3px 10px',
                borderRadius: '14px',
                border: '1px solid var(--wa-border)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}>
                <span>Branch: {branchFilter === 'recruitment' ? '💼 Recruitment' : '🦘 Migration'}</span>
                <button 
                  onClick={() => setBranchFilter('all')}
                  style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--wa-text-muted)', fontSize: '12px', padding: 0 }}
                >
                  ✕
                </button>
              </span>
            )}

            {/* Rep Filter Chip */}
            {repFilter !== 'all' && (
              <span style={{
                backgroundColor: 'var(--wa-sidebar-bg)',
                color: 'var(--wa-text-primary)',
                fontSize: '12px',
                fontWeight: 600,
                padding: '3px 10px',
                borderRadius: '14px',
                border: '1px solid var(--wa-border)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}>
                <span>Rep: {teamUsers.find(u => u.id === repFilter)?.name || repFilter}</span>
                <button 
                  onClick={() => setRepFilter('all')}
                  style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--wa-text-muted)', fontSize: '12px', padding: 0 }}
                >
                  ✕
                </button>
              </span>
            )}

            {/* Search Query Chip */}
            {searchTerm.trim() !== '' && (
              <span style={{
                backgroundColor: 'var(--wa-sidebar-bg)',
                color: 'var(--wa-text-primary)',
                fontSize: '12px',
                fontWeight: 600,
                padding: '3px 10px',
                borderRadius: '14px',
                border: '1px solid var(--wa-border)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}>
                <span>Search: "{searchTerm}"</span>
                <button 
                  onClick={() => setSearchTerm('')}
                  style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--wa-text-muted)', fontSize: '12px', padding: 0 }}
                >
                  ✕
                </button>
              </span>
            )}

            <span style={{ fontSize: '12px', color: 'var(--wa-text-secondary)', fontWeight: 500 }}>
              (Showing {filteredLeads.length} of {totalLeads} candidates)
            </span>
          </div>

          {/* Reset All Button */}
          <button
            onClick={resetAllFilters}
            style={{
              padding: '4px 10px',
              borderRadius: '6px',
              backgroundColor: 'var(--wa-sidebar-bg)',
              border: '1px solid var(--wa-border)',
              color: '#ef4444',
              fontSize: '11.5px',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              cursor: 'pointer'
            }}
          >
            <RotateCcw size={13} />
            <span>Clear All Filters</span>
          </button>
        </div>
      )}

      {/* 2.5 DUAL BRANCH VIEW SELECTOR TABS */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '12px',
        backgroundColor: 'var(--wa-sidebar-bg)',
        border: '1px solid var(--wa-border)',
        borderRadius: '12px',
        padding: '10px 16px',
        boxShadow: 'var(--shadow-sm)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '12px', fontWeight: 800, color: 'var(--wa-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
            Branch Telemetry View:
          </span>
          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
            <button
              onClick={() => setBranchFilter('all')}
              style={{
                padding: '6px 14px',
                borderRadius: '8px',
                border: 'none',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                backgroundColor: branchFilter === 'all' ? 'var(--wa-green)' : 'var(--wa-header-bg)',
                color: branchFilter === 'all' ? '#ffffff' : 'var(--wa-text-primary)',
                boxShadow: branchFilter === 'all' ? '0 2px 8px rgba(0, 168, 132, 0.3)' : 'none',
                transition: 'all 0.15s ease'
              }}
            >
              🌐 All Branches ({totalLeads})
            </button>

            <button
              onClick={() => setBranchFilter(branchFilter === 'recruitment' ? 'all' : 'recruitment')}
              style={{
                padding: '6px 14px',
                borderRadius: '8px',
                border: branchFilter === 'recruitment' ? '1.5px solid var(--wa-green)' : '1px solid var(--wa-border)',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                backgroundColor: branchFilter === 'recruitment' ? 'rgba(0, 168, 132, 0.15)' : 'var(--wa-header-bg)',
                color: branchFilter === 'recruitment' ? 'var(--wa-green)' : 'var(--wa-text-primary)',
                boxShadow: branchFilter === 'recruitment' ? '0 2px 8px rgba(0, 168, 132, 0.2)' : 'none',
                transition: 'all 0.15s ease'
              }}
            >
              💼 Recruitment Branch ({recruitmentBranchLeads.length})
            </button>

            <button
              onClick={() => setBranchFilter(branchFilter === 'migration' ? 'all' : 'migration')}
              style={{
                padding: '6px 14px',
                borderRadius: '8px',
                border: branchFilter === 'migration' ? '1.5px solid #3b82f6' : '1px solid var(--wa-border)',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                backgroundColor: branchFilter === 'migration' ? 'rgba(59, 130, 246, 0.15)' : 'var(--wa-header-bg)',
                color: branchFilter === 'migration' ? '#3b82f6' : 'var(--wa-text-primary)',
                boxShadow: branchFilter === 'migration' ? '0 2px 8px rgba(59, 130, 246, 0.2)' : 'none',
                transition: 'all 0.15s ease'
              }}
            >
              🦘 Migration Branch ({migrationBranchLeads.length})
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '11.5px', color: 'var(--wa-text-muted)' }}>
          <span>Active Sales Staff:</span>
          <strong style={{ color: 'var(--wa-text-primary)' }}>{teamUsers.length} Approved Reps</strong>
          <span>• 2 Dual WhatsApp Lines</span>
        </div>
      </div>

      {/* 3. Executive KPI Cards Grid (With ULTRA-PROMINENT Selected Highlighting) */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
        gap: '14px'
      }}>
        {/* Total Inbound Leads */}
        <div 
          onClick={() => setStatusFilter('all')}
          style={{
            backgroundColor: statusFilter === 'all' && !hasActiveFilters ? 'var(--wa-active-bg)' : 'var(--wa-sidebar-bg)',
            borderRadius: '12px',
            padding: '16px',
            border: statusFilter === 'all' && !hasActiveFilters ? '2.5px solid var(--wa-green)' : '1px solid var(--wa-border)',
            boxShadow: statusFilter === 'all' && !hasActiveFilters ? '0 0 0 2px var(--wa-green), 0 4px 14px rgba(0, 168, 132, 0.2)' : 'none',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            cursor: 'pointer',
            position: 'relative',
            transition: 'all 0.15s ease'
          }}
        >
          {statusFilter === 'all' && !hasActiveFilters && (
            <div style={{
              position: 'absolute',
              top: '8px',
              right: '8px',
              backgroundColor: 'var(--wa-green)',
              color: '#ffffff',
              fontSize: '9.5px',
              fontWeight: 700,
              padding: '2px 6px',
              borderRadius: '4px'
            }}>
              ✓ ALL LEADS
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--wa-text-secondary)' }}>
            <span style={{ fontSize: '12px', fontWeight: 600 }}>Total Inbound Leads</span>
            <Users size={16} color="var(--wa-green)" />
          </div>
          <div style={{ fontSize: '26px', fontWeight: 700, color: 'var(--wa-text-primary)' }}>
            {totalLeads}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>
            Avg {avgMessages} msgs per candidate
          </div>
        </div>

        {/* Hot Leads (5+ msgs) */}
        <div 
          onClick={() => setStatusFilter(statusFilter === 'hot' ? 'all' : 'hot')}
          style={{
            backgroundColor: statusFilter === 'hot' ? 'var(--lead-hot-bg)' : 'var(--wa-sidebar-bg)',
            borderRadius: '12px',
            padding: '16px',
            border: statusFilter === 'hot' ? '2.5px solid #ef4444' : '1px solid var(--lead-hot-border)',
            boxShadow: statusFilter === 'hot' ? '0 0 0 2px #ef4444, 0 6px 18px rgba(239, 68, 68, 0.25)' : 'none',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            cursor: 'pointer',
            position: 'relative',
            transition: 'all 0.15s ease'
          }}
        >
          {statusFilter === 'hot' && (
            <div style={{
              position: 'absolute',
              top: '8px',
              right: '8px',
              backgroundColor: '#ef4444',
              color: '#ffffff',
              fontSize: '9.5px',
              fontWeight: 700,
              padding: '2px 6px',
              borderRadius: '4px'
            }}>
              ✓ SELECTED
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--lead-hot-text)' }}>
            <span style={{ fontSize: '12px', fontWeight: 700 }}>🔥 Hot Leads (5+ Msgs)</span>
            <Flame size={16} color="#ef4444" />
          </div>
          <div style={{ fontSize: '26px', fontWeight: 700, color: 'var(--lead-hot-text)' }}>
            {hotLeads.length}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>
            {totalLeads > 0 ? `${Math.round((hotLeads.length / totalLeads) * 100)}% of pipeline` : '0%'} • High intent
          </div>
        </div>

        {/* Warm Leads (2-4 msgs) */}
        <div 
          onClick={() => setStatusFilter(statusFilter === 'warm' ? 'all' : 'warm')}
          style={{
            backgroundColor: statusFilter === 'warm' ? 'var(--lead-warm-bg)' : 'var(--wa-sidebar-bg)',
            borderRadius: '12px',
            padding: '16px',
            border: statusFilter === 'warm' ? '2.5px solid #f59e0b' : '1px solid var(--lead-warm-border)',
            boxShadow: statusFilter === 'warm' ? '0 0 0 2px #f59e0b, 0 6px 18px rgba(245, 158, 11, 0.25)' : 'none',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            cursor: 'pointer',
            position: 'relative',
            transition: 'all 0.15s ease'
          }}
        >
          {statusFilter === 'warm' && (
            <div style={{
              position: 'absolute',
              top: '8px',
              right: '8px',
              backgroundColor: '#f59e0b',
              color: '#ffffff',
              fontSize: '9.5px',
              fontWeight: 700,
              padding: '2px 6px',
              borderRadius: '4px'
            }}>
              ✓ SELECTED
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--lead-warm-text)' }}>
            <span style={{ fontSize: '12px', fontWeight: 700 }}>☀️ Warm Leads (2-4)</span>
            <Sun size={16} color="#f59e0b" />
          </div>
          <div style={{ fontSize: '26px', fontWeight: 700, color: 'var(--lead-warm-text)' }}>
            {warmLeads.length}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>
            Qualification in progress
          </div>
        </div>

        {/* Cold Leads (1 msg) */}
        <div 
          onClick={() => setStatusFilter(statusFilter === 'cold' ? 'all' : 'cold')}
          style={{
            backgroundColor: statusFilter === 'cold' ? 'var(--lead-cold-bg)' : 'var(--wa-sidebar-bg)',
            borderRadius: '12px',
            padding: '16px',
            border: statusFilter === 'cold' ? '2.5px solid #3b82f6' : '1px solid var(--lead-cold-border)',
            boxShadow: statusFilter === 'cold' ? '0 0 0 2px #3b82f6, 0 6px 18px rgba(59, 130, 246, 0.25)' : 'none',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            cursor: 'pointer',
            position: 'relative',
            transition: 'all 0.15s ease'
          }}
        >
          {statusFilter === 'cold' && (
            <div style={{
              position: 'absolute',
              top: '8px',
              right: '8px',
              backgroundColor: '#3b82f6',
              color: '#ffffff',
              fontSize: '9.5px',
              fontWeight: 700,
              padding: '2px 6px',
              borderRadius: '4px'
            }}>
              ✓ SELECTED
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--lead-cold-text)' }}>
            <span style={{ fontSize: '12px', fontWeight: 700 }}>❄️ Cold Leads (1 Msg)</span>
            <Snowflake size={16} color="#3b82f6" />
          </div>
          <div style={{ fontSize: '26px', fontWeight: 700, color: 'var(--lead-cold-text)' }}>
            {coldLeads.length}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>
            Awaiting 2nd candidate reply
          </div>
        </div>

        {/* Urgent Handover Needed */}
        <div 
          onClick={() => setStatusFilter(statusFilter === 'handover' ? 'all' : 'handover')}
          style={{
            backgroundColor: statusFilter === 'handover' ? 'rgba(239, 68, 68, 0.18)' : 'var(--wa-sidebar-bg)',
            borderRadius: '12px',
            padding: '16px',
            border: statusFilter === 'handover' 
              ? '2.5px solid #ef4444' 
              : handoverLeads.length > 0 ? '1.5px solid rgba(239, 68, 68, 0.5)' : '1px solid var(--wa-border)',
            boxShadow: statusFilter === 'handover' ? '0 0 0 2px #ef4444, 0 6px 18px rgba(239, 68, 68, 0.3)' : 'none',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            cursor: 'pointer',
            position: 'relative',
            transition: 'all 0.15s ease'
          }}
        >
          {statusFilter === 'handover' && (
            <div style={{
              position: 'absolute',
              top: '8px',
              right: '8px',
              backgroundColor: '#ef4444',
              color: '#ffffff',
              fontSize: '9.5px',
              fontWeight: 700,
              padding: '2px 6px',
              borderRadius: '4px'
            }}>
              ✓ SELECTED
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#ef4444' }}>
            <span style={{ fontSize: '12px', fontWeight: 700 }}>⚠️ Human Handover</span>
            <AlertTriangle size={16} color="#ef4444" />
          </div>
          <div style={{ fontSize: '26px', fontWeight: 700, color: handoverLeads.length > 0 ? '#ef4444' : 'var(--wa-text-primary)' }}>
            {handoverLeads.length}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>
            Requires recruiter reply
          </div>
        </div>

        {/* Screening Booked */}
        <div 
          onClick={() => setStatusFilter(statusFilter === 'scheduled' ? 'all' : 'scheduled')}
          style={{
            backgroundColor: statusFilter === 'scheduled' ? 'rgba(16, 185, 129, 0.15)' : 'var(--wa-sidebar-bg)',
            borderRadius: '12px',
            padding: '16px',
            border: statusFilter === 'scheduled' ? '2.5px solid #10b981' : '1px solid var(--wa-border)',
            boxShadow: statusFilter === 'scheduled' ? '0 0 0 2px #10b981, 0 6px 18px rgba(16, 185, 129, 0.25)' : 'none',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            cursor: 'pointer',
            position: 'relative',
            transition: 'all 0.15s ease'
          }}
        >
          {statusFilter === 'scheduled' && (
            <div style={{
              position: 'absolute',
              top: '8px',
              right: '8px',
              backgroundColor: '#10b981',
              color: '#ffffff',
              fontSize: '9.5px',
              fontWeight: 700,
              padding: '2px 6px',
              borderRadius: '4px'
            }}>
              ✓ SELECTED
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#10b981' }}>
            <span style={{ fontSize: '12px', fontWeight: 700 }}>📅 Screening Calls</span>
            <Calendar size={16} color="#10b981" />
          </div>
          <div style={{ fontSize: '26px', fontWeight: 700, color: '#10b981' }}>
            {scheduledLeads.length}
          </div>
          <div style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>
            Scheduled (Melbourne Time)
          </div>
        </div>
      </div>

      {/* 3.5. DUAL-BRANCH HEAD-TO-HEAD COMPARATIVE BENCHMARK */}
      <div style={{
        backgroundColor: 'var(--wa-sidebar-bg)',
        borderRadius: '14px',
        padding: '20px 24px',
        border: '1px solid var(--wa-border)',
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
        boxShadow: 'var(--shadow-sm)'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <TrendingUp size={18} color="var(--wa-green)" />
              <h3 style={{ fontSize: '16px', fontWeight: 800, color: 'var(--wa-text-primary)', margin: 0 }}>
                Dual-Branch Operational Benchmark (Recruitment vs Migration)
              </h3>
              <span style={{ fontSize: '10px', backgroundColor: 'rgba(0, 168, 132, 0.15)', color: 'var(--wa-green)', padding: '2px 8px', borderRadius: '10px', fontWeight: 800 }}>
                HEAD-TO-HEAD
              </span>
            </div>
            <p style={{ fontSize: '12px', color: 'var(--wa-text-secondary)', margin: '4px 0 0 0' }}>
              Comparative throughput, candidate intent conversion, and interview scheduling across our two operational divisions.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              onClick={() => setBranchFilter(branchFilter === 'recruitment' ? 'all' : 'recruitment')}
              style={{
                padding: '6px 12px',
                borderRadius: '8px',
                fontSize: '11.5px',
                fontWeight: 700,
                cursor: 'pointer',
                backgroundColor: branchFilter === 'recruitment' ? 'var(--wa-green)' : 'rgba(0, 168, 132, 0.1)',
                color: branchFilter === 'recruitment' ? '#fff' : 'var(--wa-green)',
                border: '1px solid rgba(0, 168, 132, 0.3)'
              }}
            >
              {branchFilter === 'recruitment' ? '✓ Filtering Recruitment' : 'Filter Recruitment →'}
            </button>
            <button
              onClick={() => setBranchFilter(branchFilter === 'migration' ? 'all' : 'migration')}
              style={{
                padding: '6px 12px',
                borderRadius: '8px',
                fontSize: '11.5px',
                fontWeight: 700,
                cursor: 'pointer',
                backgroundColor: branchFilter === 'migration' ? '#3b82f6' : 'rgba(59, 130, 246, 0.1)',
                color: branchFilter === 'migration' ? '#fff' : '#3b82f6',
                border: '1px solid rgba(59, 130, 246, 0.3)'
              }}
            >
              {branchFilter === 'migration' ? '✓ Filtering Migration' : 'Filter Migration →'}
            </button>
          </div>
        </div>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: '16px'
        }}>
          {/* BRANCH 1: RECRUITMENT */}
          <div style={{
            backgroundColor: branchFilter === 'recruitment' ? 'rgba(0, 168, 132, 0.08)' : 'var(--wa-header-bg)',
            border: branchFilter === 'recruitment' ? '2.5px solid var(--wa-green)' : '1px solid var(--wa-border)',
            borderRadius: '12px',
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            boxShadow: branchFilter === 'recruitment' ? '0 0 0 2px var(--wa-green), 0 4px 14px rgba(0, 168, 132, 0.2)' : 'none'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '20px' }}>💼</span>
                <div>
                  <h4 style={{ fontSize: '14px', fontWeight: 800, color: 'var(--wa-text-primary)', margin: 0 }}>
                    Recruitment Division
                  </h4>
                  <span style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>
                    Toyota • Scania • Healthcare Specialists
                  </span>
                </div>
              </div>
              <span style={{ fontSize: '10.5px', color: 'var(--wa-green)', fontWeight: 700, backgroundColor: 'rgba(0, 168, 132, 0.15)', padding: '2px 8px', borderRadius: '8px' }}>
                Line: +61 420 746 737
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', textAlign: 'center' }}>
              <div style={{ backgroundColor: 'var(--wa-sidebar-bg)', padding: '8px', borderRadius: '8px', border: '1px solid var(--wa-border)' }}>
                <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--wa-text-primary)' }}>{branchComparison.recruitment.total}</div>
                <div style={{ fontSize: '10px', color: 'var(--wa-text-muted)', fontWeight: 600 }}>CANDIDATES</div>
              </div>
              <div style={{ backgroundColor: 'var(--wa-sidebar-bg)', padding: '8px', borderRadius: '8px', border: '1px solid var(--wa-border)' }}>
                <div style={{ fontSize: '18px', fontWeight: 800, color: '#ef4444' }}>{branchComparison.recruitment.hot}</div>
                <div style={{ fontSize: '10px', color: 'var(--wa-text-muted)', fontWeight: 600 }}>🔥 HOT INTENT</div>
              </div>
              <div style={{ backgroundColor: 'var(--wa-sidebar-bg)', padding: '8px', borderRadius: '8px', border: '1px solid var(--wa-border)' }}>
                <div style={{ fontSize: '18px', fontWeight: 800, color: '#10b981' }}>{branchComparison.recruitment.scheduled}</div>
                <div style={{ fontSize: '10px', color: 'var(--wa-text-muted)', fontWeight: 600 }}>📅 SCREENINGS</div>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px' }}>
                <span style={{ color: 'var(--wa-text-secondary)' }}>Qualification Rate:</span>
                <strong style={{ color: 'var(--wa-green)' }}>{branchComparison.recruitment.convRate}% of branch volume</strong>
              </div>
              <div style={{ width: '100%', height: '6px', backgroundColor: 'var(--wa-border)', borderRadius: '3px', overflow: 'hidden' }}>
                <div style={{ width: `${branchComparison.recruitment.convRate}%`, height: '100%', backgroundColor: 'var(--wa-green)', borderRadius: '3px' }} />
              </div>
            </div>

            <div style={{ fontSize: '11px', color: 'var(--wa-text-muted)', display: 'flex', justifyContent: 'space-between' }}>
              <span>Assigned Reps: <strong>{recruitmentRepsList.length > 0 ? recruitmentRepsList.map(r => r.name).join(', ') : 'None yet (Register sales reps)'}</strong></span>
              <span style={{ color: '#ef4444', fontWeight: 600 }}>⚠️ {branchComparison.recruitment.handover} handovers</span>
            </div>
          </div>

          {/* BRANCH 2: MIGRATION */}
          <div style={{
            backgroundColor: branchFilter === 'migration' ? 'rgba(59, 130, 246, 0.08)' : 'var(--wa-header-bg)',
            border: branchFilter === 'migration' ? '2.5px solid #3b82f6' : '1px solid var(--wa-border)',
            borderRadius: '12px',
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
            boxShadow: branchFilter === 'migration' ? '0 0 0 2px #3b82f6, 0 4px 14px rgba(59, 130, 246, 0.2)' : 'none'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '20px' }}>🦘</span>
                <div>
                  <h4 style={{ fontSize: '14px', fontWeight: 800, color: 'var(--wa-text-primary)', margin: 0 }}>
                    Migration Division
                  </h4>
                  <span style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>
                    Visas: 189 Skilled • 190 Nominated • 485 • WHV
                  </span>
                </div>
              </div>
              <span style={{ fontSize: '10.5px', color: '#3b82f6', fontWeight: 700, backgroundColor: 'rgba(59, 130, 246, 0.15)', padding: '2px 8px', borderRadius: '8px' }}>
                Line: +61 424 035 081
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '8px', textAlign: 'center' }}>
              <div style={{ backgroundColor: 'var(--wa-sidebar-bg)', padding: '8px', borderRadius: '8px', border: '1px solid var(--wa-border)' }}>
                <div style={{ fontSize: '18px', fontWeight: 800, color: 'var(--wa-text-primary)' }}>{branchComparison.migration.total}</div>
                <div style={{ fontSize: '10px', color: 'var(--wa-text-muted)', fontWeight: 600 }}>CANDIDATES</div>
              </div>
              <div style={{ backgroundColor: 'var(--wa-sidebar-bg)', padding: '8px', borderRadius: '8px', border: '1px solid var(--wa-border)' }}>
                <div style={{ fontSize: '18px', fontWeight: 800, color: '#ef4444' }}>{branchComparison.migration.hot}</div>
                <div style={{ fontSize: '10px', color: 'var(--wa-text-muted)', fontWeight: 600 }}>🔥 HOT INTENT</div>
              </div>
              <div style={{ backgroundColor: 'var(--wa-sidebar-bg)', padding: '8px', borderRadius: '8px', border: '1px solid var(--wa-border)' }}>
                <div style={{ fontSize: '18px', fontWeight: 800, color: '#10b981' }}>{branchComparison.migration.scheduled}</div>
                <div style={{ fontSize: '10px', color: 'var(--wa-text-muted)', fontWeight: 600 }}>📅 SCREENINGS</div>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px' }}>
                <span style={{ color: 'var(--wa-text-secondary)' }}>Qualification Rate:</span>
                <strong style={{ color: '#3b82f6' }}>{branchComparison.migration.convRate}% of branch volume</strong>
              </div>
              <div style={{ width: '100%', height: '6px', backgroundColor: 'var(--wa-border)', borderRadius: '3px', overflow: 'hidden' }}>
                <div style={{ width: `${branchComparison.migration.convRate}%`, height: '100%', backgroundColor: '#3b82f6', borderRadius: '3px' }} />
              </div>
            </div>

            <div style={{ fontSize: '11px', color: 'var(--wa-text-muted)', display: 'flex', justifyContent: 'space-between' }}>
              <span>Assigned Reps: <strong>{migrationRepsList.length > 0 ? migrationRepsList.map(r => r.name).join(', ') : 'None yet (Register sales reps)'}</strong></span>
              <span style={{ color: '#ef4444', fontWeight: 600 }}>⚠️ {branchComparison.migration.handover} handovers</span>
            </div>
          </div>
        </div>
      </div>

      {/* 4. Recruitment Conversion Funnel (Visual Pipeline Flow with Visible Active State) */}
      <div style={{
        backgroundColor: 'var(--wa-sidebar-bg)',
        borderRadius: '12px',
        padding: '20px',
        border: '1px solid var(--wa-border)',
        display: 'flex',
        flexDirection: 'column',
        gap: '14px'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--wa-text-primary)', margin: 0 }}>
              Candidate Engagement & Conversion Funnel
            </h3>
            <p style={{ fontSize: '12.5px', color: 'var(--wa-text-secondary)', margin: '2px 0 0 0' }}>
              Drop-off telemetry from initial inbound inquiry to screening scheduled. Click any stage to filter.
            </p>
          </div>
        </div>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: '12px'
        }}>
          {funnelSteps.map((step) => {
            const isStepActive = statusFilter === step.filterValue;

            return (
              <div
                key={step.id}
                onClick={() => setStatusFilter(isStepActive ? 'all' : step.filterValue)}
                style={{
                  backgroundColor: isStepActive ? 'var(--wa-active-bg)' : 'var(--wa-header-bg)',
                  borderRadius: '10px',
                  padding: '14px',
                  border: isStepActive ? `2.5px solid ${step.color}` : '1px solid rgba(134, 150, 160, 0.15)',
                  boxShadow: isStepActive ? `0 0 0 2px ${step.color}, 0 6px 18px ${step.color}33` : 'none',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  position: 'relative',
                  overflow: 'hidden'
                }}
              >
                {/* Visual Progress Bar Tint */}
                <div style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  bottom: 0,
                  width: `${step.pct}%`,
                  backgroundColor: step.color,
                  opacity: isStepActive ? 0.22 : 0.08,
                  zIndex: 0
                }} />

                <div style={{ position: 'relative', zIndex: 1, display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '12px', fontWeight: isStepActive ? 700 : 600, color: isStepActive ? step.color : 'var(--wa-text-secondary)' }}>
                      {step.label}
                    </span>
                    {isStepActive && (
                      <span style={{
                        fontSize: '9px',
                        backgroundColor: step.color,
                        color: '#ffffff',
                        fontWeight: 700,
                        padding: '1px 5px',
                        borderRadius: '4px'
                      }}>
                        ✓ ACTIVE
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px' }}>
                    <span style={{ fontSize: '22px', fontWeight: 700, color: step.color }}>
                      {step.count}
                    </span>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--wa-text-muted)' }}>
                      ({step.pct}%)
                    </span>
                  </div>
                  <span style={{ fontSize: '10.5px', color: 'var(--wa-text-muted)' }}>
                    {step.subtext}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 5. NEXT-LEVEL VISUAL INTELLIGENCE RADAR (Interactive SVG Donut & Stale Hot Leads Alert) */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
        gap: '16px'
      }}>
        {/* Radar Card 1: Pipeline Temperature Donut Visualizer */}
        <div style={{
          backgroundColor: 'var(--wa-sidebar-bg)',
          borderRadius: '12px',
          padding: '20px',
          border: '1px solid var(--wa-border)',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--wa-text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
              <PieChart size={16} color="var(--wa-green)" />
              <span>Lead Temperature Mix Ratio</span>
            </h3>
            <span style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>{totalLeads} Total</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-around', gap: '16px' }}>
            {/* Custom Interactive SVG Donut */}
            <div style={{ position: 'relative', width: '130px', height: '130px', flexShrink: 0 }}>
              <svg width="130" height="130" viewBox="0 0 100 100" style={{ transform: 'rotate(-90deg)' }}>
                {/* Background Ring */}
                <circle cx="50" cy="50" r="38" stroke="rgba(134, 150, 160, 0.15)" strokeWidth="14" fill="none" />
                
                {/* Cold Segment (Blue) */}
                <circle 
                  cx="50" 
                  cy="50" 
                  r="38" 
                  stroke="#3b82f6" 
                  strokeWidth="14" 
                  strokeDasharray={`${totalLeads > 0 ? (coldLeads.length / totalLeads) * 238.76 : 0} 238.76`}
                  strokeDashoffset="0"
                  fill="none" 
                  style={{ transition: 'stroke-dasharray 0.5s ease' }}
                />

                {/* Warm Segment (Amber) */}
                <circle 
                  cx="50" 
                  cy="50" 
                  r="38" 
                  stroke="#f59e0b" 
                  strokeWidth="14" 
                  strokeDasharray={`${totalLeads > 0 ? (warmLeads.length / totalLeads) * 238.76 : 0} 238.76`}
                  strokeDashoffset={`-${totalLeads > 0 ? (coldLeads.length / totalLeads) * 238.76 : 0}`}
                  fill="none" 
                  style={{ transition: 'all 0.5s ease' }}
                />

                {/* Hot Segment (Red) */}
                <circle 
                  cx="50" 
                  cy="50" 
                  r="38" 
                  stroke="#ef4444" 
                  strokeWidth="14" 
                  strokeDasharray={`${totalLeads > 0 ? (hotLeads.length / totalLeads) * 238.76 : 0} 238.76`}
                  strokeDashoffset={`-${totalLeads > 0 ? ((coldLeads.length + warmLeads.length) / totalLeads) * 238.76 : 0}`}
                  fill="none" 
                  style={{ transition: 'all 0.5s ease' }}
                />
              </svg>

              {/* Center Donut Label */}
              <div style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center'
              }}>
                <span style={{ fontSize: '20px', fontWeight: 800, color: 'var(--wa-text-primary)' }}>
                  {totalLeads > 0 ? `${Math.round((hotLeads.length / totalLeads) * 100)}%` : '0%'}
                </span>
                <span style={{ fontSize: '9px', fontWeight: 700, color: '#ef4444', textTransform: 'uppercase' }}>
                  HOT RATIO
                </span>
              </div>
            </div>

            {/* Donut Legend */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', flex: 1 }}>
              <div 
                onClick={() => setStatusFilter(statusFilter === 'hot' ? 'all' : 'hot')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  cursor: 'pointer',
                  padding: '4px 6px',
                  borderRadius: '6px',
                  backgroundColor: statusFilter === 'hot' ? 'var(--lead-hot-bg)' : 'transparent'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#ef4444' }} />
                  <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--wa-text-primary)' }}>Hot (5+)</span>
                </div>
                <span style={{ fontSize: '12px', fontWeight: 700, color: '#ef4444' }}>{hotLeads.length}</span>
              </div>

              <div 
                onClick={() => setStatusFilter(statusFilter === 'warm' ? 'all' : 'warm')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  cursor: 'pointer',
                  padding: '4px 6px',
                  borderRadius: '6px',
                  backgroundColor: statusFilter === 'warm' ? 'var(--lead-warm-bg)' : 'transparent'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#f59e0b' }} />
                  <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--wa-text-primary)' }}>Warm (2-4)</span>
                </div>
                <span style={{ fontSize: '12px', fontWeight: 700, color: '#f59e0b' }}>{warmLeads.length}</span>
              </div>

              <div 
                onClick={() => setStatusFilter(statusFilter === 'cold' ? 'all' : 'cold')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  cursor: 'pointer',
                  padding: '4px 6px',
                  borderRadius: '6px',
                  backgroundColor: statusFilter === 'cold' ? 'var(--lead-cold-bg)' : 'transparent'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#3b82f6' }} />
                  <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--wa-text-primary)' }}>Cold (1)</span>
                </div>
                <span style={{ fontSize: '12px', fontWeight: 700, color: '#3b82f6' }}>{coldLeads.length}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Radar Card 2: "Stale Hot Leads" Re-engagement Alert (>24h silent) */}
        <div style={{
          backgroundColor: 'var(--wa-sidebar-bg)',
          borderRadius: '12px',
          padding: '20px',
          border: '1px solid var(--wa-border)',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--wa-text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Clock size={16} color="#ef4444" />
              <span>Candidate Retention & Re-engagement</span>
            </h3>
            <span style={{
              fontSize: '10px',
              fontWeight: 700,
              backgroundColor: staleHotLeads.length > 0 ? '#fee2e2' : 'rgba(16, 185, 129, 0.15)',
              color: staleHotLeads.length > 0 ? '#b91c1c' : '#10b981',
              padding: '2px 8px',
              borderRadius: '10px'
            }}>
              {staleHotLeads.length > 0 ? `${staleHotLeads.length} AT-RISK` : 'HEALTHY'}
            </span>
          </div>

          <p style={{ fontSize: '12px', color: 'var(--wa-text-secondary)', margin: 0 }}>
            High-intent Hot candidates (5+ messages) who haven't had dialogue in the last 24 hours. Re-engage immediately before they consider other sponsors.
          </p>

          <div style={{
            backgroundColor: 'var(--wa-header-bg)',
            borderRadius: '8px',
            padding: '12px',
            border: '1px solid rgba(134, 150, 160, 0.12)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}>
            <div>
              <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--wa-text-primary)' }}>
                {staleHotLeads.length} Hot Leads Awaiting Touchpoint
              </span>
              <div style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>
                Click below to filter and send WhatsApp follow-ups
              </div>
            </div>

            <button
              onClick={() => setStatusFilter(statusFilter === 'stale_hot' ? 'all' : 'stale_hot')}
              style={{
                padding: '6px 12px',
                borderRadius: '6px',
                backgroundColor: statusFilter === 'stale_hot' ? '#ef4444' : 'rgba(239, 68, 68, 0.12)',
                color: statusFilter === 'stale_hot' ? '#ffffff' : '#ef4444',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                fontSize: '11.5px',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              {statusFilter === 'stale_hot' ? '✓ Filtered' : 'Filter At-Risk'}
            </button>
          </div>
        </div>
      </div>

      {/* 5.5. SALES TEAM LIVE PERFORMANCE LEADERBOARD & SHELLY AI TELEMETRY */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))',
        gap: '18px'
      }}>
        {/* WIDGET 1: SALES TEAM REP LIVE LEADERBOARD */}
        <div style={{
          backgroundColor: 'var(--wa-sidebar-bg)',
          borderRadius: '14px',
          padding: '20px 24px',
          border: '1px solid var(--wa-border)',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
          boxShadow: 'var(--shadow-sm)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Award size={18} color="var(--wa-green)" />
                <h3 style={{ fontSize: '15px', fontWeight: 800, color: 'var(--wa-text-primary)', margin: 0 }}>
                  Sales Team Live Performance Leaderboard
                </h3>
                <span style={{ fontSize: '10px', backgroundColor: 'rgba(0, 168, 132, 0.15)', color: 'var(--wa-green)', padding: '2px 8px', borderRadius: '10px', fontWeight: 800 }}>
                  ACTIVE REPS
                </span>
              </div>
              <span style={{ fontSize: '12px', color: 'var(--wa-text-secondary)', marginTop: '2px' }}>
                Round-robin pipeline distribution and conversion tracking. Click a rep to isolate their leads.
              </span>
            </div>

            {repFilter !== 'all' && (
              <button 
                onClick={() => setRepFilter('all')}
                style={{ fontSize: '11.5px', color: '#ef4444', fontWeight: 700, background: 'transparent', border: 'none', cursor: 'pointer' }}
              >
                ✕ Clear Rep Filter
              </button>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {repLeaderboard.map((item, idx) => {
              const isSelected = repFilter === item.rep.id;
              const isRec = item.rep.branch === 'recruitment';

              return (
                <div
                  key={item.rep.id}
                  onClick={() => setRepFilter(isSelected ? 'all' : item.rep.id)}
                  style={{
                    backgroundColor: isSelected ? 'var(--wa-active-bg)' : 'var(--wa-header-bg)',
                    border: isSelected ? `2.5px solid ${isRec ? 'var(--wa-green)' : '#3b82f6'}` : '1px solid var(--wa-border)',
                    boxShadow: isSelected ? `0 0 0 2px ${isRec ? 'var(--wa-green)' : '#3b82f6'}, 0 4px 14px rgba(0,0,0,0.15)` : 'none',
                    borderRadius: '10px',
                    padding: '12px 14px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{
                      width: '32px',
                      height: '32px',
                      borderRadius: '50%',
                      backgroundColor: isRec ? 'rgba(0, 168, 132, 0.15)' : 'rgba(59, 130, 246, 0.15)',
                      color: isRec ? 'var(--wa-green)' : '#3b82f6',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 800,
                      fontSize: '12px',
                      border: `1.5px solid ${isRec ? 'var(--wa-green)' : '#3b82f6'}`
                    }}>
                      #{idx + 1}
                    </div>

                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontWeight: 700, fontSize: '13px', color: 'var(--wa-text-primary)' }}>
                          {item.rep.name}
                        </span>
                        <span style={{
                          fontSize: '9.5px',
                          fontWeight: 800,
                          backgroundColor: isRec ? 'rgba(0, 168, 132, 0.15)' : 'rgba(59, 130, 246, 0.15)',
                          color: isRec ? 'var(--wa-green)' : '#3b82f6',
                          padding: '1px 5px',
                          borderRadius: '4px'
                        }}>
                          {isRec ? '💼 Recruitment' : '🦘 Migration'}
                        </span>
                        <span style={{
                          fontSize: '9px',
                          color: '#10b981',
                          fontWeight: 700,
                          display: 'flex',
                          alignItems: 'center',
                          gap: '2px'
                        }}>
                          <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#10b981' }} />
                          ON SHIFT
                        </span>
                      </div>
                      <span style={{ fontSize: '11px', color: 'var(--wa-text-secondary)' }}>
                        {item.rep.email}
                      </span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '13px', fontWeight: 800, color: 'var(--wa-text-primary)' }}>
                        {item.total} leads <span style={{ color: '#ef4444' }}>({item.hot} 🔥)</span>
                      </div>
                      <div style={{ fontSize: '10.5px', color: 'var(--wa-text-muted)' }}>
                        📅 {item.scheduled} Booked • {item.convRate}% Hot Conv
                      </div>
                    </div>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setRepFilter(isSelected ? 'all' : item.rep.id);
                      }}
                      style={{
                        padding: '4px 10px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        fontWeight: 700,
                        backgroundColor: isSelected ? 'var(--wa-green)' : 'rgba(134, 150, 160, 0.12)',
                        color: isSelected ? '#fff' : 'var(--wa-text-primary)',
                        border: 'none',
                        cursor: 'pointer',
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {isSelected ? '✓ Filtered' : 'Filter →'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* WIDGET 2: SHELLY AI COPILOT VS HUMAN ESCALATION TELEMETRY */}
        <div style={{
          backgroundColor: 'var(--wa-sidebar-bg)',
          borderRadius: '14px',
          padding: '20px 24px',
          border: '1px solid var(--wa-border)',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
          boxShadow: 'var(--shadow-sm)'
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Bot size={18} color="#a855f7" />
              <h3 style={{ fontSize: '15px', fontWeight: 800, color: 'var(--wa-text-primary)', margin: 0 }}>
                Shelly AI Copilot vs Human Agent Autonomous Telemetry
              </h3>
              <span style={{ fontSize: '10px', backgroundColor: 'rgba(168, 85, 247, 0.15)', color: '#a855f7', padding: '2px 8px', borderRadius: '10px', fontWeight: 800 }}>
                AI COPILOT
              </span>
            </div>
            <span style={{ fontSize: '12px', color: 'var(--wa-text-secondary)', marginTop: '2px' }}>
              Autonomous candidate screening containment vs escalation to human recruitment consultants.
            </span>
          </div>

          {/* AI vs Human Split Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div style={{
              backgroundColor: 'rgba(168, 85, 247, 0.08)',
              border: '1.5px solid rgba(168, 85, 247, 0.25)',
              borderRadius: '10px',
              padding: '14px',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px'
            }}>
              <span style={{ fontSize: '11px', fontWeight: 700, color: '#a855f7', textTransform: 'uppercase' }}>
                AI Autonomous Containment
              </span>
              <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--wa-text-primary)' }}>
                84.6%
              </div>
              <span style={{ fontSize: '10.5px', color: 'var(--wa-text-muted)' }}>
                Handled from greeting to qualification without human delay
              </span>
              <div style={{ fontSize: '11px', color: '#10b981', fontWeight: 700, marginTop: '4px' }}>
                ⚡ Avg AI Latency: 1.8s
              </div>
            </div>

            <div style={{
              backgroundColor: 'rgba(239, 68, 68, 0.08)',
              border: '1.5px solid rgba(239, 68, 68, 0.25)',
              borderRadius: '10px',
              padding: '14px',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px'
            }}>
              <span style={{ fontSize: '11px', fontWeight: 700, color: '#ef4444', textTransform: 'uppercase' }}>
                Human Agent Escalation
              </span>
              <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--wa-text-primary)' }}>
                15.4%
              </div>
              <span style={{ fontSize: '10.5px', color: 'var(--wa-text-muted)' }}>
                {handoverLeads.length} leads handed over for custom salary / complex visas
              </span>
              <div style={{ fontSize: '11px', color: '#3b82f6', fontWeight: 700, marginTop: '4px' }}>
                ⏱️ Human SLA Avg: 8.4m
              </div>
            </div>
          </div>

          {/* Top Handover Triggers */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--wa-text-primary)' }}>
              Top Handover Escalation Triggers:
            </span>
            {[
              { label: 'Complex Australian Visa Pathway (189/190/482)', pct: 42, color: '#3b82f6' },
              { label: 'Heavy Vehicle / Diesel Trade Cert Assessment', pct: 28, color: '#00a884' },
              { label: 'Relocation Allowance & Sponsorship Terms Inquiry', pct: 18, color: '#f59e0b' },
              { label: 'Candidate Requested Direct Phone Call / Urgent Call', pct: 12, color: '#ef4444' }
            ].map((item, idx) => (
              <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px' }}>
                  <span style={{ color: 'var(--wa-text-secondary)' }}>{item.label}</span>
                  <strong style={{ color: item.color }}>{item.pct}%</strong>
                </div>
                <div style={{ width: '100%', height: '5px', backgroundColor: 'var(--wa-border)', borderRadius: '3px', overflow: 'hidden' }}>
                  <div style={{ width: `${item.pct}%`, height: '100%', backgroundColor: item.color, borderRadius: '3px' }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 6. Two-Column Operational Matrices (Sectors & Global Sourcing with Prominent Selected States) */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))',
        gap: '18px'
      }}>
        {/* Column A: Sector & Target Hiring Demand Matrix */}
        <div style={{
          backgroundColor: 'var(--wa-sidebar-bg)',
          borderRadius: '12px',
          padding: '20px',
          border: '1px solid var(--wa-border)',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--wa-text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Briefcase size={16} color="var(--wa-green)" />
              <span>Target Sector Pipeline Breakdown</span>
            </h3>
            {sectorFilter !== 'all' && (
              <button 
                onClick={() => setSectorFilter('all')}
                style={{ fontSize: '11px', color: '#ef4444', fontWeight: 700, cursor: 'pointer', border: 'none', background: 'transparent' }}
              >
                ✕ Clear Sector Filter
              </button>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {Object.entries(sectorCategories).map(([key, cat]) => {
              const count = cat.leads.length;
              const pct = totalLeads > 0 ? Math.round((count / totalLeads) * 100) : 0;
              const isSelected = sectorFilter === key;

              return (
                <div 
                  key={key}
                  onClick={() => setSectorFilter(isSelected ? 'all' : key)}
                  style={{
                    backgroundColor: isSelected ? 'var(--wa-active-bg)' : 'var(--wa-header-bg)',
                    border: isSelected ? '2.5px solid var(--wa-green)' : '1px solid rgba(134, 150, 160, 0.1)',
                    boxShadow: isSelected ? '0 0 0 2px var(--wa-green), 0 4px 14px rgba(0, 168, 132, 0.25)' : 'none',
                    borderRadius: '8px',
                    padding: '10px 14px',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '16px' }}>{cat.icon}</span>
                      <span style={{ fontSize: '13px', fontWeight: isSelected ? 700 : 600, color: 'var(--wa-text-primary)' }}>
                        {cat.label}
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {isSelected && (
                        <span style={{
                          fontSize: '9px',
                          backgroundColor: 'var(--wa-green)',
                          color: '#ffffff',
                          fontWeight: 700,
                          padding: '1px 5px',
                          borderRadius: '4px'
                        }}>
                          ✓ ACTIVE
                        </span>
                      )}
                      {cat.hot > 0 && (
                        <span style={{
                          fontSize: '10.5px',
                          fontWeight: 700,
                          backgroundColor: 'var(--lead-hot-bg)',
                          color: 'var(--lead-hot-text)',
                          padding: '1px 6px',
                          borderRadius: '4px'
                        }}>
                          🔥 {cat.hot} Hot
                        </span>
                      )}
                      <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--wa-text-primary)' }}>
                        {count}
                      </span>
                    </div>
                  </div>

                  {/* Progress bar */}
                  <div style={{ height: '4px', backgroundColor: 'rgba(134, 150, 160, 0.2)', borderRadius: '2px', overflow: 'hidden' }}>
                    <div style={{
                      width: `${pct}%`,
                      height: '100%',
                      backgroundColor: 'var(--wa-green)',
                      borderRadius: '2px'
                    }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Column B: Global Sourcing & Timezone Intelligence */}
        <div style={{
          backgroundColor: 'var(--wa-sidebar-bg)',
          borderRadius: '12px',
          padding: '20px',
          border: '1px solid var(--wa-border)',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--wa-text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Globe size={16} color="var(--wa-green)" />
              <span>International Candidate Origin & Timezones</span>
            </h3>

            {/* Daytime Awake Now Button with Clear Selected State */}
            <button
              onClick={() => setStatusFilter(statusFilter === 'active_hours' ? 'all' : 'active_hours')}
              style={{
                fontSize: '11px',
                padding: '4px 10px',
                borderRadius: '12px',
                backgroundColor: statusFilter === 'active_hours' ? '#10b981' : 'rgba(16, 185, 129, 0.15)',
                color: statusFilter === 'active_hours' ? '#ffffff' : '#10b981',
                fontWeight: 700,
                border: statusFilter === 'active_hours' ? '1.5px solid #10b981' : 'none',
                boxShadow: statusFilter === 'active_hours' ? '0 0 0 2px #10b981, 0 2px 8px rgba(16, 185, 129, 0.3)' : 'none',
                cursor: 'pointer'
              }}
            >
              {statusFilter === 'active_hours' ? '✓ ' : ''}☀️ {awakeNowLeads.length} Awake Now
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {countryCounts.slice(0, 6).map(country => {
              const pct = totalLeads > 0 ? Math.round((country.count / totalLeads) * 100) : 0;
              return (
                <div 
                  key={country.name}
                  style={{
                    backgroundColor: 'var(--wa-header-bg)',
                    borderRadius: '8px',
                    padding: '8px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    border: '1px solid rgba(134, 150, 160, 0.1)'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '16px' }}>{country.flag}</span>
                    <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--wa-text-primary)' }}>
                      {country.name}
                    </span>
                    <span style={{ fontSize: '11px', color: 'var(--wa-text-muted)' }}>
                      ({country.awakeCount} active daylight)
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {country.hotCount > 0 && (
                      <span style={{ fontSize: '10px', color: '#ef4444', fontWeight: 700 }}>
                        🔥 {country.hotCount}
                      </span>
                    )}
                    <span style={{
                      fontSize: '12px',
                      fontWeight: 700,
                      color: 'var(--wa-text-primary)',
                      backgroundColor: 'var(--wa-active-bg)',
                      padding: '2px 8px',
                      borderRadius: '10px'
                    }}>
                      {country.count} ({pct}%)
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Dual WhatsApp Lines Split with Click-to-Filter */}
          <div style={{
            marginTop: '6px',
            paddingTop: '12px',
            borderTop: '1px solid var(--wa-border)',
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '10px'
          }}>
            <div 
              onClick={() => setLineFilter(lineFilter === 'line1' ? 'all' : 'line1')}
              style={{
                backgroundColor: lineFilter === 'line1' ? 'var(--wa-active-bg)' : 'var(--wa-header-bg)',
                borderRadius: '8px',
                padding: '10px',
                border: lineFilter === 'line1' ? '2px solid var(--wa-green)' : '1px solid rgba(134, 150, 160, 0.1)',
                cursor: 'pointer'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '10px', color: 'var(--wa-text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Line 1 • Trade
                </span>
                {lineFilter === 'line1' && (
                  <span style={{ fontSize: '9px', color: 'var(--wa-green)', fontWeight: 700 }}>✓ ACTIVE</span>
                )}
              </div>
              <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--wa-text-primary)', marginTop: '2px' }}>
                {lineStats.line1.number}
              </div>
              <div style={{ fontSize: '11px', color: 'var(--wa-green)', fontWeight: 600, marginTop: '2px' }}>
                {lineStats.line1.total} chats ({lineStats.line1.hot} 🔥)
              </div>
            </div>

            <div 
              onClick={() => setLineFilter(lineFilter === 'line2' ? 'all' : 'line2')}
              style={{
                backgroundColor: lineFilter === 'line2' ? 'var(--wa-active-bg)' : 'var(--wa-header-bg)',
                borderRadius: '8px',
                padding: '10px',
                border: lineFilter === 'line2' ? '2px solid var(--wa-green)' : '1px solid rgba(134, 150, 160, 0.1)',
                cursor: 'pointer'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '10px', color: 'var(--wa-text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                  Line 2 • Healthcare
                </span>
                {lineFilter === 'line2' && (
                  <span style={{ fontSize: '9px', color: 'var(--wa-green)', fontWeight: 700 }}>✓ ACTIVE</span>
                )}
              </div>
              <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--wa-text-primary)', marginTop: '2px' }}>
                {lineStats.line2.number}
              </div>
              <div style={{ fontSize: '11px', color: 'var(--wa-green)', fontWeight: 600, marginTop: '2px' }}>
                {lineStats.line2.total} chats ({lineStats.line2.hot} 🔥)
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 7. Master Candidate Intelligence Table */}
      <div 
        id="analytics-master-table"
        style={{
          backgroundColor: 'var(--wa-sidebar-bg)',
          borderRadius: '12px',
          padding: '20px',
          border: '1px solid var(--wa-border)',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px'
        }}
      >
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px'
        }}>
          <div>
            <h3 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--wa-text-primary)', margin: 0 }}>
              Live Candidate Master Pipeline ({filteredLeads.length})
            </h3>
            <span style={{ fontSize: '12px', color: 'var(--wa-text-muted)' }}>
              Click any candidate to open instant AI intelligence preview or open WhatsApp dialogue.
            </span>
          </div>

          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            {/* Search Input */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              backgroundColor: 'var(--wa-header-bg)',
              borderRadius: '8px',
              padding: '6px 12px',
              gap: '8px',
              border: searchTerm ? '1.5px solid var(--wa-green)' : '1px solid var(--wa-border)'
            }}>
              <Search size={14} color="var(--wa-text-secondary)" />
              <input
                type="text"
                placeholder="Search candidate, phone, role..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  fontSize: '12.5px',
                  color: 'var(--wa-text-primary)',
                  width: '180px'
                }}
              />
              {searchTerm && (
                <button onClick={() => setSearchTerm('')} style={{ color: 'var(--wa-text-muted)', fontSize: '12px', background: 'transparent', border: 'none', cursor: 'pointer' }}>
                  ✕
                </button>
              )}
            </div>

            {/* Status Filter Dropdown with Active Border */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{
                backgroundColor: statusFilter !== 'all' ? 'var(--wa-active-bg)' : 'var(--wa-header-bg)',
                border: statusFilter !== 'all' ? '2px solid var(--wa-green)' : '1px solid var(--wa-border)',
                borderRadius: '8px',
                padding: '6px 10px',
                fontSize: '12px',
                color: 'var(--wa-text-primary)',
                fontWeight: 600
              }}
            >
              <option value="all">Filter: All Temperatures</option>
              <option value="hot">🔥 Hot (5+ msgs)</option>
              <option value="warm">☀️ Warm (2-4 msgs)</option>
              <option value="cold">❄️ Cold (1 msg)</option>
              <option value="handover">⚠️ Urgent Handover</option>
              <option value="scheduled">📅 Screening Booked</option>
              <option value="active_hours">☀️ Awake / Active Hours</option>
              <option value="stale_hot">⏰ Stale Hot (&gt;24h silent)</option>
              <option value="engaged">💬 Engaged (2+ msgs)</option>
            </select>

            {/* Sector Filter Dropdown with Active Border */}
            <select
              value={sectorFilter}
              onChange={(e) => setSectorFilter(e.target.value)}
              style={{
                backgroundColor: sectorFilter !== 'all' ? 'var(--wa-active-bg)' : 'var(--wa-header-bg)',
                border: sectorFilter !== 'all' ? '2px solid var(--wa-green)' : '1px solid var(--wa-border)',
                borderRadius: '8px',
                padding: '6px 10px',
                fontSize: '12px',
                color: 'var(--wa-text-primary)',
                fontWeight: 600
              }}
            >
              <option value="all">Filter: All Sectors</option>
              <option value="toyota">🔧 Toyota Heavy Vehicle</option>
              <option value="scania">🚛 Scania Heavy Vehicle</option>
              <option value="healthcare">🏥 Healthcare Specialists</option>
              <option value="visas">🦘 Visas & WHV</option>
              <option value="other">📄 General Applicants</option>
            </select>

            {/* Branch Filter Dropdown */}
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              style={{
                backgroundColor: branchFilter !== 'all' ? 'var(--wa-active-bg)' : 'var(--wa-header-bg)',
                border: branchFilter !== 'all' ? '2px solid var(--wa-green)' : '1px solid var(--wa-border)',
                borderRadius: '8px',
                padding: '6px 10px',
                fontSize: '12px',
                color: 'var(--wa-text-primary)',
                fontWeight: 600
              }}
            >
              <option value="all">Branch: All</option>
              <option value="recruitment">💼 Recruitment Branch</option>
              <option value="migration">🦘 Migration Branch</option>
            </select>

            {/* Rep Filter Dropdown */}
            <select
              value={repFilter}
              onChange={(e) => setRepFilter(e.target.value)}
              style={{
                backgroundColor: repFilter !== 'all' ? 'var(--wa-active-bg)' : 'var(--wa-header-bg)',
                border: repFilter !== 'all' ? '2px solid var(--wa-green)' : '1px solid var(--wa-border)',
                borderRadius: '8px',
                padding: '6px 10px',
                fontSize: '12px',
                color: 'var(--wa-text-primary)',
                fontWeight: 600
              }}
            >
              <option value="all">Rep: All Sales Reps</option>
              {teamUsers.map(r => (
                <option key={r.id} value={r.id}>{r.name} ({BRANCHES[r.branch]?.shortName})</option>
              ))}
            </select>
          </div>
        </div>

        {/* Master Table Content */}
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '12.5px' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--wa-border)', color: 'var(--wa-text-muted)' }}>
                <th style={{ padding: '10px 12px', fontWeight: 600 }}>Candidate</th>
                <th style={{ padding: '10px 12px', fontWeight: 600 }}>Branch & Sales Rep</th>
                <th style={{ padding: '10px 12px', fontWeight: 600 }}>Origin & Local Time</th>
                <th style={{ padding: '10px 12px', fontWeight: 600 }}>Target Sector / Role</th>
                <th style={{ padding: '10px 12px', fontWeight: 600 }}>AI Match</th>
                <th style={{ padding: '10px 12px', fontWeight: 600 }}>Messages</th>
                <th style={{ padding: '10px 12px', fontWeight: 600 }}>Temperature</th>
                <th style={{ padding: '10px 12px', fontWeight: 600 }}>Screening & ATS</th>
                <th style={{ padding: '10px 12px', fontWeight: 600, textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredLeads.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ padding: '36px', textAlign: 'center', color: 'var(--wa-text-muted)' }}>
                    No candidates matched the current filters.
                    <div style={{ marginTop: '8px' }}>
                      <button 
                        onClick={resetAllFilters}
                        style={{
                          padding: '6px 14px',
                          borderRadius: '6px',
                          backgroundColor: 'var(--wa-green)',
                          color: '#ffffff',
                          border: 'none',
                          fontWeight: 600,
                          fontSize: '12px',
                          cursor: 'pointer'
                        }}
                      >
                        Reset Filters
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                paginatedLeads.map((lead) => {
                  const countryInfo = lead.countryInfo;
                  const isHot = lead.lead_status === 'hot';
                  const isWarm = lead.lead_status === 'warm';
                  const isSelectedInTable = selectedCandidateId === lead.id;
                  const leadBranch = determineLeadBranch(lead);

                  return (
                    <tr 
                      key={lead.id}
                      onClick={() => setSelectedCandidateId(lead.id)}
                      style={{
                        borderBottom: '1px solid rgba(134, 150, 160, 0.08)',
                        backgroundColor: isSelectedInTable ? 'rgba(0, 168, 132, 0.12)' : 'transparent',
                        transition: 'background-color 0.15s ease',
                        cursor: 'pointer'
                      }}
                      onMouseEnter={(e) => {
                        if (!isSelectedInTable) e.currentTarget.style.backgroundColor = 'var(--wa-hover-bg)';
                      }}
                      onMouseLeave={(e) => {
                        if (!isSelectedInTable) e.currentTarget.style.backgroundColor = 'transparent';
                      }}
                    >
                      {/* Candidate Column */}
                      <td style={{ padding: '12px' }}>
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                          <span style={{ fontWeight: 600, color: 'var(--wa-text-primary)' }}>
                            {lead.name || lead.phone}
                          </span>
                          <span style={{ fontSize: '11px', color: 'var(--wa-text-secondary)' }}>
                            {formatPhoneNumber(lead.phone)}
                          </span>
                        </div>
                      </td>

                      {/* Branch & Sales Rep Column */}
                      <td style={{ padding: '12px' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                          <span style={{
                            fontSize: '10px',
                            fontWeight: 800,
                            backgroundColor: leadBranch === 'migration' ? 'rgba(59, 130, 246, 0.12)' : 'rgba(0, 168, 132, 0.12)',
                            color: leadBranch === 'migration' ? '#3b82f6' : 'var(--wa-green)',
                            padding: '1px 6px',
                            borderRadius: '4px',
                            width: 'fit-content'
                          }}>
                            {leadBranch === 'migration' ? '🦘 Migration' : '💼 Recruitment'}
                          </span>
                          <span style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--wa-text-primary)' }}>
                            {lead.assigned_to_name || 'Round-Robin Queue'}
                          </span>
                        </div>
                      </td>

                      {/* Origin & Local Time */}
                      <td style={{ padding: '12px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontSize: '14px' }}>{countryInfo?.flag}</span>
                          <div style={{ display: 'flex', flexDirection: 'column' }}>
                            <span style={{ color: 'var(--wa-text-primary)', fontWeight: 500 }}>
                              {countryInfo?.name || 'International'}
                            </span>
                            <span style={{
                              fontSize: '10.5px',
                              color: countryInfo?.hoursStatus?.color || 'var(--wa-text-muted)',
                              fontWeight: 600
                            }}>
                              {countryInfo?.candidateTimeStr} • {countryInfo?.hoursStatus?.label}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Sector Column */}
                      <td style={{ padding: '12px', color: 'var(--wa-text-primary)' }}>
                        <span style={{
                          fontSize: '11.5px',
                          backgroundColor: 'var(--wa-header-bg)',
                          padding: '3px 8px',
                          borderRadius: '6px',
                          border: '1px solid rgba(134, 150, 160, 0.15)',
                          display: 'inline-block',
                          maxWidth: '220px',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap'
                        }}>
                          {lead.sectorTag}
                        </span>
                      </td>

                      {/* AI Match Score Gauge */}
                      <td style={{ padding: '12px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                          <span style={{
                            fontSize: '11.5px',
                            fontWeight: 700,
                            color: lead.matchData.score >= 85 ? 'var(--wa-green)' : '#f59e0b'
                          }}>
                            {lead.matchData.score}%
                          </span>
                          <span style={{ fontSize: '10px', color: 'var(--wa-text-muted)' }}>
                            {lead.matchData.score >= 85 ? '⭐' : '•'}
                          </span>
                        </div>
                      </td>

                      {/* Messages Column */}
                      <td style={{ padding: '12px' }}>
                        <span style={{
                          fontSize: '11px',
                          fontWeight: 700,
                          padding: '2px 6px',
                          borderRadius: '4px',
                          backgroundColor: isHot ? 'var(--lead-hot-bg)' : isWarm ? 'var(--lead-warm-bg)' : 'var(--lead-cold-bg)',
                          color: isHot ? 'var(--lead-hot-text)' : isWarm ? 'var(--lead-warm-text)' : 'var(--lead-cold-text)'
                        }}>
                          {lead.computedMsgCount} msgs
                        </span>
                      </td>

                      {/* Temperature Badge */}
                      <td style={{ padding: '12px' }}>
                        <span style={{
                          fontSize: '10.5px',
                          textTransform: 'uppercase',
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: '4px',
                          backgroundColor: isHot ? 'var(--lead-hot-bg)' : isWarm ? 'var(--lead-warm-bg)' : 'var(--lead-cold-bg)',
                          color: isHot ? 'var(--lead-hot-text)' : isWarm ? 'var(--lead-warm-text)' : 'var(--lead-cold-text)',
                          border: `1px solid ${isHot ? 'var(--lead-hot-border)' : isWarm ? 'var(--lead-warm-border)' : 'var(--lead-cold-border)'}`
                        }}>
                          {isHot ? '🔥 HOT' : isWarm ? '☀️ WARM' : '❄️ COLD'}
                        </span>
                      </td>

                      {/* Screening Date & ATS Stage */}
                      <td style={{ padding: '12px' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                          {lead.hasScreening ? (
                            <span style={{ color: '#10b981', fontWeight: 600, fontSize: '11px', display: 'flex', alignItems: 'center', gap: '3px' }}>
                              <CheckCircle size={12} />
                              <span>{formatMelbourneDate(lead.screening_date || lead.meeting_time_melbourne)}</span>
                            </span>
                          ) : (
                            <span style={{ color: 'var(--wa-text-muted)', fontSize: '11px' }}>
                              Not scheduled
                            </span>
                          )}
                          <span style={{ fontSize: '10.5px', color: 'var(--wa-text-secondary)' }}>
                            {lead.ats_status || 'Sourced'}
                          </span>
                        </div>
                      </td>

                      {/* Action Buttons */}
                      <td style={{ padding: '12px', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedCandidateId(lead.id);
                            }}
                            title="Quick Intelligence Preview"
                            className="btn-secondary hover-scale"
                            style={{
                              padding: '5px 10px',
                              fontSize: '11px',
                              fontWeight: 600,
                              borderRadius: '6px'
                            }}
                          >
                            <Eye size={13} />
                            <span>Preview</span>
                          </button>

                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectConversation(lead.id);
                            }}
                            title="Open live WhatsApp chat"
                            className="btn-primary hover-scale"
                            style={{
                              padding: '5px 12px',
                              fontSize: '11px',
                              fontWeight: 700,
                              borderRadius: '6px'
                            }}
                          >
                            <MessageSquare size={13} />
                            <span>Chat</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>

          {/* Full Pagination Bar */}
          <div style={{
            padding: '12px 18px',
            backgroundColor: 'var(--wa-header-bg)',
            borderTop: '1px solid var(--wa-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px'
          }}>
            {/* Left: Range text & page size selector */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '12.5px', color: 'var(--wa-text-secondary)', fontWeight: 500 }}>
                Showing <strong style={{ color: 'var(--wa-text-primary)' }}>{totalLeadsCount === 0 ? 0 : startIndex + 1}</strong>–<strong style={{ color: 'var(--wa-text-primary)' }}>{endIndex}</strong> of <strong style={{ color: 'var(--wa-text-primary)' }}>{totalLeadsCount}</strong> candidates
              </span>

              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ fontSize: '11.5px', color: 'var(--wa-text-muted)' }}>Per page:</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    const val = e.target.value === 'all' ? 'all' : Number(e.target.value);
                    setPageSize(val);
                    setCurrentPage(1);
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
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                  <option value="all">All ({totalLeadsCount})</option>
                </select>
              </div>
            </div>

            {/* Right: Page navigation buttons */}
            {!isAllPages && totalPages > 1 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                {/* First Page */}
                <button
                  onClick={() => handlePageChange(1)}
                  disabled={safeCurrentPage === 1}
                  title="First Page"
                  style={{
                    padding: '5px 8px',
                    borderRadius: '6px',
                    backgroundColor: 'var(--wa-sidebar-bg)',
                    color: safeCurrentPage === 1 ? 'var(--wa-text-muted)' : 'var(--wa-text-primary)',
                    border: '1px solid var(--wa-border)',
                    cursor: safeCurrentPage === 1 ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    opacity: safeCurrentPage === 1 ? 0.35 : 1
                  }}
                >
                  <ChevronsLeft size={14} />
                </button>

                {/* Previous Page */}
                <button
                  onClick={() => handlePageChange(Math.max(1, safeCurrentPage - 1))}
                  disabled={safeCurrentPage === 1}
                  title="Previous Page"
                  style={{
                    padding: '5px 10px',
                    borderRadius: '6px',
                    backgroundColor: 'var(--wa-sidebar-bg)',
                    color: safeCurrentPage === 1 ? 'var(--wa-text-muted)' : 'var(--wa-text-primary)',
                    border: '1px solid var(--wa-border)',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: safeCurrentPage === 1 ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    opacity: safeCurrentPage === 1 ? 0.35 : 1
                  }}
                >
                  <ChevronLeft size={14} />
                  <span>Prev</span>
                </button>

                {/* Page Number Pills */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  {getPageNumbers(safeCurrentPage, totalPages).map((p, idx) => {
                    if (p === '...') {
                      return (
                        <span key={`ell-${idx}`} style={{ padding: '0 4px', color: 'var(--wa-text-muted)', fontSize: '12px' }}>
                          …
                        </span>
                      );
                    }
                    const isActive = p === safeCurrentPage;
                    return (
                      <button
                        key={p}
                        onClick={() => handlePageChange(p)}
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

                {/* Next Page */}
                <button
                  onClick={() => handlePageChange(Math.min(totalPages, safeCurrentPage + 1))}
                  disabled={safeCurrentPage === totalPages}
                  title="Next Page"
                  style={{
                    padding: '5px 10px',
                    borderRadius: '6px',
                    backgroundColor: 'var(--wa-sidebar-bg)',
                    color: safeCurrentPage === totalPages ? 'var(--wa-text-muted)' : 'var(--wa-text-primary)',
                    border: '1px solid var(--wa-border)',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: safeCurrentPage === totalPages ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    opacity: safeCurrentPage === totalPages ? 0.35 : 1
                  }}
                >
                  <span>Next</span>
                  <ChevronRight size={14} />
                </button>

                {/* Last Page */}
                <button
                  onClick={() => handlePageChange(totalPages)}
                  disabled={safeCurrentPage === totalPages}
                  title="Last Page"
                  style={{
                    padding: '5px 8px',
                    borderRadius: '6px',
                    backgroundColor: 'var(--wa-sidebar-bg)',
                    color: safeCurrentPage === totalPages ? 'var(--wa-text-muted)' : 'var(--wa-text-primary)',
                    border: '1px solid var(--wa-border)',
                    cursor: safeCurrentPage === totalPages ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    opacity: safeCurrentPage === totalPages ? 0.35 : 1
                  }}
                >
                  <ChevronsRight size={14} />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 8. NEXT-LEVEL CANDIDATE QUICK-INTELLIGENCE FLYOUT DRAWER */}
      {activePreviewCandidate && (
        <div style={{
          position: 'fixed',
          top: 0,
          right: 0,
          bottom: 0,
          width: '420px',
          maxWidth: '90vw',
          backgroundColor: 'var(--wa-sidebar-bg)',
          borderLeft: '1.5px solid var(--wa-border)',
          boxShadow: '-8px 0 32px rgba(0, 0, 0, 0.35)',
          zIndex: 9999,
          display: 'flex',
          flexDirection: 'column',
          animation: 'slideIn 0.2s ease-out'
        }}>
          {/* Drawer Header */}
          <div style={{
            padding: '16px 20px',
            backgroundColor: 'var(--wa-header-bg)',
            borderBottom: '1px solid var(--wa-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Sparkles size={16} color="var(--wa-green)" />
              <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--wa-text-primary)', margin: 0 }}>
                Candidate Intelligence Profile
              </h3>
            </div>

            <button
              onClick={() => setSelectedCandidateId(null)}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--wa-icon-default)',
                cursor: 'pointer',
                padding: '4px'
              }}
            >
              <X size={20} />
            </button>
          </div>

          {/* Drawer Content */}
          <div style={{
            flex: 1,
            overflowY: 'auto',
            padding: '20px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px'
          }}>
            {/* Candidate Header Profile */}
            <div style={{
              backgroundColor: 'var(--wa-header-bg)',
              borderRadius: '10px',
              padding: '16px',
              border: '1px solid var(--wa-border)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '17px', fontWeight: 700, color: 'var(--wa-text-primary)' }}>
                  {activePreviewCandidate.name || activePreviewCandidate.phone}
                </span>

                <span style={{
                  fontSize: '10.5px',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  padding: '2px 7px',
                  borderRadius: '4px',
                  backgroundColor: activePreviewCandidate.lead_status === 'hot' 
                    ? 'var(--lead-hot-bg)' 
                    : activePreviewCandidate.lead_status === 'warm' 
                    ? 'var(--lead-warm-bg)' 
                    : 'var(--lead-cold-bg)',
                  color: activePreviewCandidate.lead_status === 'hot' 
                    ? 'var(--lead-hot-text)' 
                    : activePreviewCandidate.lead_status === 'warm' 
                    ? 'var(--lead-warm-text)' 
                    : 'var(--lead-cold-text)'
                }}>
                  {activePreviewCandidate.lead_status === 'hot' ? '🔥 HOT' : activePreviewCandidate.lead_status === 'warm' ? '☀️ WARM' : '❄️ COLD'}
                </span>
              </div>

              <div style={{ fontSize: '13px', color: 'var(--wa-green)', fontWeight: 600 }}>
                {activePreviewCandidate.sectorTag}
              </div>

              <div style={{ fontSize: '12px', color: 'var(--wa-text-secondary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Phone size={13} />
                <span>{formatPhoneNumber(activePreviewCandidate.phone)}</span>
              </div>

              {/* Timezone & Origin Pill */}
              <div style={{
                marginTop: '4px',
                padding: '6px 10px',
                borderRadius: '8px',
                backgroundColor: activePreviewCandidate.countryInfo.hoursStatus.bg,
                color: activePreviewCandidate.countryInfo.hoursStatus.color,
                fontSize: '11.5px',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}>
                <span>{activePreviewCandidate.countryInfo.flag}</span>
                <span>{activePreviewCandidate.countryInfo.name}</span>
                <span>•</span>
                <span>{activePreviewCandidate.countryInfo.candidateTimeStr}</span>
                <span>({activePreviewCandidate.countryInfo.hoursStatus.label})</span>
              </div>
            </div>

            {/* AI Match Score Gauge */}
            <div style={{
              backgroundColor: 'var(--wa-header-bg)',
              borderRadius: '10px',
              padding: '16px',
              border: '1px solid var(--wa-border)',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--wa-text-secondary)' }}>
                  Orbit AU Match Score
                </span>
                <span style={{ fontSize: '18px', fontWeight: 800, color: 'var(--wa-green)' }}>
                  {activePreviewCandidate.matchData.score}%
                </span>
              </div>

              {/* Score Progress Bar */}
              <div style={{ height: '6px', backgroundColor: 'rgba(134, 150, 160, 0.2)', borderRadius: '3px', overflow: 'hidden' }}>
                <div style={{
                  width: `${activePreviewCandidate.matchData.score}%`,
                  height: '100%',
                  backgroundColor: 'var(--wa-green)',
                  borderRadius: '3px'
                }} />
              </div>

              {/* Match Factors */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '4px' }}>
                {activePreviewCandidate.matchData.breakdown.map((item, idx) => (
                  <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px' }}>
                    <span style={{ color: 'var(--wa-text-secondary)' }}>✓ {item.label}</span>
                    <span style={{ fontWeight: 600, color: 'var(--wa-green)' }}>{item.points}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Engagement Depth & Status Details */}
            <div style={{
              backgroundColor: 'var(--wa-header-bg)',
              borderRadius: '10px',
              padding: '16px',
              border: '1px solid var(--wa-border)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px'
            }}>
              <span style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', color: 'var(--wa-text-secondary)' }}>
                Candidate Telemetry
              </span>

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                <span style={{ color: 'var(--wa-text-muted)' }}>Messages Exchanged:</span>
                <span style={{ fontWeight: 700, color: 'var(--wa-text-primary)' }}>
                  {activePreviewCandidate.computedMsgCount} messages
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                <span style={{ color: 'var(--wa-text-muted)' }}>Human Handover:</span>
                <span style={{ fontWeight: 700, color: activePreviewCandidate.human_handover_required ? '#ef4444' : 'var(--wa-green)' }}>
                  {activePreviewCandidate.human_handover_required ? '⚠️ Required' : 'AI Autonomous'}
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                <span style={{ color: 'var(--wa-text-muted)' }}>Screening Call:</span>
                <span style={{ fontWeight: 600, color: activePreviewCandidate.hasScreening ? '#10b981' : 'var(--wa-text-secondary)' }}>
                  {formatMelbourneDate(activePreviewCandidate.screening_date || activePreviewCandidate.meeting_time_melbourne)}
                </span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                <span style={{ color: 'var(--wa-text-muted)' }}>ATS Pipeline Stage:</span>
                <span style={{ fontWeight: 600, color: 'var(--wa-text-primary)' }}>
                  {activePreviewCandidate.ats_status || 'Sourced'}
                </span>
              </div>

              {activePreviewCandidate.last_message && (
                <div style={{
                  marginTop: '8px',
                  padding: '8px 10px',
                  backgroundColor: 'var(--wa-active-bg)',
                  borderRadius: '6px',
                  fontSize: '11.5px',
                  color: 'var(--wa-text-primary)',
                  lineHeight: '1.4'
                }}>
                  <b>Last message:</b> "{activePreviewCandidate.last_message}"
                </div>
              )}
            </div>
          </div>

          {/* Drawer Bottom Actions */}
          <div style={{
            padding: '16px 20px',
            backgroundColor: 'var(--wa-header-bg)',
            borderTop: '1px solid var(--wa-border)',
            display: 'flex',
            gap: '10px'
          }}>
            <button
              onClick={() => {
                onSelectConversation(activePreviewCandidate.id);
                setSelectedCandidateId(null);
              }}
              style={{
                flex: 1,
                padding: '10px 16px',
                borderRadius: '8px',
                backgroundColor: 'var(--wa-green)',
                color: '#ffffff',
                fontSize: '13px',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                cursor: 'pointer',
                border: 'none',
                boxShadow: '0 2px 8px rgba(0, 168, 132, 0.3)'
              }}
            >
              <MessageSquare size={16} />
              <span>Open WhatsApp Dialogue</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
