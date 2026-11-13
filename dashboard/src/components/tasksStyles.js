// Styles of the Sales team portal (Tasks). One scoped stylesheet; every class starts with st-. Product UI: one accent, one neutral ramp, one family.
export const TASKS_CSS = `
.st{--st-bg:#f3f5f9;--st-surface:#fff;--st-line:#e3e8f0;--st-line-soft:#edf0f6;--st-ink:#0f172a;--st-ink-2:#475569;--st-ink-3:#64748b;
  --st-side:#0e1a35;--st-side-2:#16254a;--st-side-ink:#c9d3ea;--st-accent:#3b6df0;--st-accent-ink:#2a54c8;--st-accent-soft:#e8eefe;
  --st-red:#c9372c;--st-red-soft:#fdecea;--st-amber:#a15c07;--st-amber-soft:#fdf1dc;--st-green:#157347;--st-green-soft:#e4f5ec;--st-grey-soft:#eef1f6;
  display:grid;grid-template-columns:248px minmax(0,1fr);width:100%;height:100%;min-height:0;background:var(--st-bg);color:var(--st-ink);
  font-family:var(--font-sans,'Plus Jakarta Sans',system-ui,sans-serif);font-size:13.5px;line-height:1.45;font-variant-numeric:tabular-nums}
.st *{box-sizing:border-box}
.st ::selection{background:#cfdcff}
.st button{font:inherit;color:inherit}
.st :focus-visible{outline:2px solid var(--st-accent);outline-offset:2px;border-radius:6px}

/* sidebar */
.st-side{display:flex;flex-direction:column;gap:18px;padding:16px 12px;background:var(--st-side);color:var(--st-side-ink);overflow-y:auto;min-height:0}
.st-brand{display:flex;align-items:center;gap:10px;padding:2px 8px 4px}
.st-mark{width:30px;height:30px;border-radius:9px;background:var(--st-accent);display:grid;place-items:center;color:#fff}
.st-brand b{display:block;color:#fff;font-size:14px;font-weight:700;letter-spacing:-.01em}
.st-brand span{display:block;font-size:11.5px;color:#8fa0c6}
.st-group{display:flex;flex-direction:column;gap:2px}
.st-group-title{padding:0 10px 6px;font-size:11.5px;font-weight:600;color:#7f90b8}
.st-nav{display:flex;align-items:center;gap:10px;width:100%;padding:8px 10px;border:0;border-radius:9px;background:transparent;color:var(--st-side-ink);text-align:left;cursor:pointer;transition:background .15s,color .15s}
.st-nav:hover{background:rgba(255,255,255,.06);color:#fff}
.st-nav[aria-selected=true],.st-nav[aria-current=true]{background:var(--st-side-2);color:#fff;font-weight:600}
.st-nav svg{flex:none;opacity:.85}
.st-nav-count{margin-left:auto;min-width:22px;padding:1px 7px;border-radius:999px;background:rgba(255,255,255,.1);color:#dbe4fb;font-size:11.5px;font-weight:600;text-align:center}
.st-nav[aria-selected=true] .st-nav-count{background:var(--st-accent);color:#fff}
.st-side-foot{margin-top:auto;display:flex;flex-direction:column;gap:2px;padding-top:12px;border-top:1px solid rgba(255,255,255,.08)}
.st-me{display:flex;align-items:center;gap:10px;padding:8px 10px}
.st-me b{display:block;color:#fff;font-size:13px}
.st-me>div>span{display:block;font-size:11.5px;color:#8fa0c6}
.st-avatar{flex:none;width:32px;height:32px;border-radius:50%;display:grid;place-items:center;font-size:12.5px;font-weight:700;color:#fff;background:var(--st-accent)}
.st-avatar.sm{width:28px;height:28px;font-size:11.5px}
.st-avatar.lg{width:44px;height:44px;font-size:16px}

/* main */
.st-main{display:flex;flex-direction:column;min-width:0;min-height:0;overflow-y:auto;padding:22px 28px 32px}
.st-main>*{flex-shrink:0}
.st-head{display:flex;align-items:flex-end;gap:12px;flex-wrap:wrap;margin-bottom:16px}
.st-head h1{margin:0;font-size:22px;font-weight:800;letter-spacing:-.02em}
.st-head p{margin:2px 0 0;color:var(--st-ink-3);font-size:12.5px}
.st-head-tools{display:flex;gap:8px;margin-left:auto;align-items:center;flex-wrap:wrap}
.st-search{position:relative}
.st-search svg{position:absolute;left:10px;top:50%;transform:translateY(-50%);color:var(--st-ink-3);pointer-events:none}
.st-input{height:34px;padding:0 10px;border:1px solid var(--st-line);border-radius:9px;background:var(--st-surface);color:var(--st-ink);font:inherit;font-size:13px}
.st-input::placeholder{color:#8591a5}
.st-input:hover{border-color:#cbd4e3}
.st-input:focus{outline:2px solid var(--st-accent);outline-offset:0;border-color:var(--st-accent)}
.st-search .st-input{padding-left:32px;width:260px}
textarea.st-input{height:auto;padding:8px 10px;resize:vertical;width:100%}
.st-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:34px;padding:0 12px;border:1px solid var(--st-line);border-radius:9px;background:var(--st-surface);color:var(--st-ink);font-size:13px;font-weight:600;cursor:pointer;transition:background .15s,border-color .15s,transform .1s}
.st-btn:hover:not(:disabled){background:#f7f9fd;border-color:#cbd4e3}
.st-btn:active:not(:disabled){transform:translateY(1px)}
.st-btn:disabled{opacity:.5;cursor:not-allowed}
.st-btn.primary{background:var(--st-accent);border-color:var(--st-accent);color:#fff}
.st-btn.primary:hover:not(:disabled){background:var(--st-accent-ink);border-color:var(--st-accent-ink)}
.st-btn.ghost{border-color:transparent;background:transparent;color:var(--st-accent-ink)}
.st-btn.ghost:hover:not(:disabled){background:var(--st-accent-soft);border-color:transparent}
.st-btn.sm{height:28px;padding:0 10px;font-size:12.5px}
.st-btn.icon{width:34px;padding:0}
.st-spin{animation:st-spin 1s linear infinite}
@keyframes st-spin{to{transform:rotate(360deg)}}

/* summary strip */
.st-strip{display:flex;flex-wrap:wrap;margin:0 0 14px;padding:0;border:1px solid var(--st-line);border-radius:12px;background:var(--st-surface);overflow:hidden}
.st-strip>div{flex:1 1 150px;padding:11px 16px;border-right:1px solid var(--st-line-soft)}
.st-strip>div:last-child{border-right:0}
.st-strip dt{margin:0;color:var(--st-ink-3);font-size:12px;font-weight:600}
.st-strip dd{margin:1px 0 0;display:flex;flex-wrap:wrap;align-items:baseline;gap:0 6px;font-size:20px;font-weight:800;letter-spacing:-.02em}
.st-strip dd small{color:var(--st-ink-3);font-size:11.5px;font-weight:500;letter-spacing:0}
.st-strip .is-red dd{color:var(--st-red)}

/* list */
.st-listwrap{border:1px solid var(--st-line);border-radius:12px;background:var(--st-surface);overflow:clip}
.st-scroll{container-type:inline-size;overflow:visible}
.st-panel .st-scroll{overflow-x:auto}

.st-table{width:100%;border-collapse:separate;border-spacing:0}
.st-table th{position:sticky;top:0;z-index:1;padding:9px 12px;background:#f8fafd;border-bottom:1px solid var(--st-line);color:var(--st-ink-3);font-size:11.5px;font-weight:700;text-align:left;white-space:nowrap}
.st-table th.r,.st-table td.r{text-align:right}
.st-col-ref{display:none}
.st-table td{white-space:nowrap;padding:10px 12px;border-bottom:1px solid var(--st-line-soft);vertical-align:middle}
.st-table tbody tr{cursor:pointer;transition:background .12s}
.st-table tbody tr:hover{background:#f7f9fd}
.st-table tbody tr:last-child td{border-bottom:0}
.st-who{display:flex;align-items:center;gap:10px;min-width:0}
.st-who>div{min-width:0}
.st-who b{max-width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.st-who b{display:block;font-weight:600}
.st-who>div>span{display:block;color:var(--st-ink-3);font-size:12px}
.st-two b{display:block;font-weight:600;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.st-two span{display:block;color:var(--st-ink-3);font-size:12px;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.st-pill{display:inline-flex;align-items:center;max-width:180px;padding:2px 9px;border-radius:999px;background:var(--st-grey-soft);color:var(--st-ink-2);font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.st-pill.amber{background:var(--st-amber-soft);color:var(--st-amber)}
.st-pill.green{background:var(--st-green-soft);color:var(--st-green)}
.st-pill.red{background:var(--st-red-soft);color:var(--st-red)}
.st-pill.blue{background:var(--st-accent-soft);color:var(--st-accent-ink)}
.st-steps{display:flex;align-items:center;gap:8px;white-space:nowrap}
.st-dots{display:inline-flex;gap:3px}
.st-dots i{width:7px;height:7px;border-radius:50%;background:#d5dbe7}
.st-dots i.on{background:var(--st-accent)}
.st-more{display:flex;justify-content:center;padding:12px;border-top:1px solid var(--st-line-soft)}

/* empty + loading */
.st-empty{display:grid;place-items:center;gap:6px;padding:48px 20px;text-align:center;color:var(--st-ink-3)}
.st-empty svg{color:#9aa7bd}
.st-empty b{color:var(--st-ink);font-size:15px}
.st-empty p{margin:0;max-width:380px}
.st-skel{display:grid;gap:1px;background:var(--st-line-soft)}
.st-skel i{display:block;height:54px;background:linear-gradient(90deg,#f3f5f9,#fff,#f3f5f9);background-size:200% 100%;animation:st-shim 1.4s ease-in-out infinite}
@keyframes st-shim{from{background-position:200% 0}to{background-position:-200% 0}}
.st-alert{margin:0 0 12px;padding:10px 12px;border:1px solid #f3c3be;border-radius:10px;background:var(--st-red-soft);color:#8f2119;font-weight:600}

/* drawer */
.st-scrim{position:fixed;inset:0;z-index:70;display:flex;justify-content:flex-end;background:rgba(15,23,42,.38);animation:st-fade .18s ease-out}
.st-drawer{display:flex;flex-direction:column;width:min(500px,100%);height:100%;background:var(--st-surface);box-shadow:-12px 0 32px rgba(15,23,42,.16);animation:st-slide .22s cubic-bezier(.2,.8,.2,1)}
@keyframes st-fade{from{opacity:0}to{opacity:1}}
@keyframes st-slide{from{transform:translateX(24px);opacity:.6}to{transform:none;opacity:1}}
.st-d-head{display:flex;align-items:center;gap:12px;padding:16px 18px;border-bottom:1px solid var(--st-line)}
.st-d-head h2{margin:0;font-size:17px;font-weight:800;letter-spacing:-.01em}
.st-d-head .st-phone{display:flex;align-items:center;gap:6px;margin-top:2px;color:var(--st-ink-2)}
.st-d-body{flex:1;min-height:0;overflow-y:auto;padding:16px 18px;display:grid;gap:18px;align-content:start}
.st-d-foot{display:flex;gap:8px;align-items:center;justify-content:space-between;padding:12px 18px;border-top:1px solid var(--st-line);background:#fafbfd}
.st-facts{display:grid;grid-template-columns:1fr 1fr;gap:12px 18px;margin:0}
.st-facts dt{color:var(--st-ink-3);font-size:12px;font-weight:600}
.st-facts dd{margin:1px 0 0;font-weight:600}
.st-facts .wide{grid-column:1/-1}
.st-sec h3{margin:0 0 8px;font-size:12.5px;font-weight:700;color:var(--st-ink-2)}
.st-note{margin:0;padding:10px 12px;border-radius:10px;background:var(--st-grey-soft);color:var(--st-ink-2);white-space:pre-wrap;font-size:12.5px}
.st-details summary{cursor:pointer;color:var(--st-accent-ink);font-weight:600;font-size:12.5px}
.st-timeline{display:grid;gap:0;margin:0;padding:0;list-style:none;max-height:170px;overflow:auto}
.st-timeline li{position:relative;padding:0 0 12px 18px;font-size:12.5px}
.st-timeline li::before{content:"";position:absolute;left:3px;top:6px;width:7px;height:7px;border-radius:50%;background:var(--st-accent)}
.st-timeline li::after{content:"";position:absolute;left:6px;top:15px;bottom:-2px;width:1px;background:var(--st-line)}
.st-timeline li:last-child::after{display:none}
.st-timeline time{display:block;color:var(--st-ink-3);font-size:11.5px}
.st-options{display:grid;gap:8px;margin:0;padding:0;border:0}
.st-opt{position:relative;display:flex;gap:12px;align-items:flex-start;padding:11px 12px;border:1px solid var(--st-line);border-radius:11px;background:var(--st-surface);cursor:pointer;transition:border-color .15s,background .15s}
.st-opt:hover{border-color:#bfcbe2}
.st-opt input{position:absolute;opacity:0;pointer-events:none}
.st-opt:has(input:checked){border-color:var(--st-accent);background:var(--st-accent-soft);box-shadow:0 0 0 1px var(--st-accent) inset}
.st-opt:has(input:focus-visible){outline:2px solid var(--st-accent);outline-offset:2px}
.st-opt-ico{flex:none;width:30px;height:30px;border-radius:9px;display:grid;place-items:center;background:var(--st-grey-soft);color:var(--st-ink-2)}
.st-opt:has(input:checked) .st-opt-ico{background:var(--st-accent);color:#fff}
.st-opt b{display:block;font-weight:700}
.st-opt span.h{display:block;color:var(--st-ink-3);font-size:12px}
.st-other{display:grid;gap:8px;margin-top:2px}
.st-preview{display:flex;align-items:center;gap:8px;margin:0;padding:9px 12px;border-radius:10px;background:var(--st-green-soft);color:var(--st-green);font-weight:700}
.st-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.st-label{font-size:12.5px;font-weight:600;color:var(--st-ink-2)}

/* admin */
.st-seg{display:inline-flex;padding:3px;border-radius:10px;background:#e8ecf4}
.st-seg button{height:28px;padding:0 12px;border:0;border-radius:8px;background:transparent;color:var(--st-ink-2);font-size:12.5px;font-weight:600;cursor:pointer}
.st-seg button[aria-pressed=true]{background:var(--st-surface);color:var(--st-ink);box-shadow:0 1px 2px rgba(15,23,42,.12)}
.st-panel{margin-bottom:16px;border:1px solid var(--st-line);border-radius:12px;background:var(--st-surface);overflow:hidden}
.st-panel>header{display:flex;align-items:center;gap:8px;padding:12px 16px;border-bottom:1px solid var(--st-line-soft)}
.st-panel>header h3{margin:0;font-size:14px;font-weight:700}
.st-panel>header p{margin:0;color:var(--st-ink-3);font-size:12px}
.st-panel>.st-body{padding:14px 16px}
.st-panel .st-table th,.st-panel .st-table td{padding-left:10px;padding-right:10px}
.st-bar{display:flex;height:10px;border-radius:999px;overflow:hidden;background:var(--st-grey-soft);min-width:140px}
.st-bar i{display:block;height:100%}
.st-bar .c1{background:#94a3b8}.st-bar .c2{background:#e0a030}.st-bar .c3{background:#2f9e68}.st-bar .c4{background:var(--st-accent)}
.st-legend{display:flex;gap:14px;flex-wrap:wrap;color:var(--st-ink-3);font-size:12px}
.st-legend i{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:6px;vertical-align:-1px}
.st-setting{display:grid;gap:8px;max-width:520px}
.st-hol{display:flex;justify-content:space-between;align-items:center;padding:7px 0;border-bottom:1px solid var(--st-line-soft)}
.st-hint{margin:0;color:var(--st-ink-3);font-size:12.5px}

@media (max-width:900px){
  .st{grid-template-columns:1fr;grid-template-rows:auto minmax(0,1fr)}
  .st-side{flex-direction:row;align-items:center;gap:6px;padding:10px;overflow-x:auto;overflow-y:hidden}
  .st-brand,.st-group-title,.st-side-foot .st-me{display:none}
  .st-group{flex-direction:row}
  .st-nav{white-space:nowrap;width:auto}
  .st-side-foot{margin:0;flex-direction:row;border:0;padding:0}
  .st-main{padding:16px 14px 28px}
  .st-search .st-input{width:100%}
  .st-head-tools{margin-left:0;width:100%}
  .st-search{flex:1}
  .st-scroll{overflow-x:auto}
  .st-side{scrollbar-width:none}
  .st-side::-webkit-scrollbar{display:none}
  .st-strip{display:grid;grid-template-columns:1fr 1fr}
  .st-strip>div{border-right:0;border-bottom:1px solid var(--st-line-soft)}
  .st-strip>div:nth-child(odd){border-right:1px solid var(--st-line-soft)}
  .st-strip>div:nth-last-child(-n+2){border-bottom:0}
  .st-hero-main,.st-hero-chart{padding:14px 16px}
}
/* today panel */
.st-hero{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(250px,1fr);margin-bottom:14px;border:1px solid var(--st-line);border-radius:14px;background:var(--st-surface);overflow:hidden}
.st-hero-main{display:grid;gap:12px;align-content:start;padding:18px 20px}
.st-hero-main h2{margin:0;font-size:19px;font-weight:800;letter-spacing:-.015em}
.st-hero-main p{margin:0;color:var(--st-ink-2)}
.st-progress{height:10px;border-radius:999px;background:var(--st-grey-soft);overflow:hidden}
.st-progress i{display:block;height:100%;border-radius:999px;background:var(--st-accent);transition:width .4s cubic-bezier(.2,.8,.2,1)}
.st-progress-meta{display:flex;justify-content:space-between;color:var(--st-ink-3);font-size:12px}
.st-hero-chart{display:grid;gap:8px;align-content:start;padding:14px 18px;border-left:1px solid var(--st-line-soft);background:#fafbfe}
.st-hero-chart h3{margin:0;color:var(--st-ink-2);font-size:12.5px;font-weight:700}
.st-cols{display:flex;align-items:flex-end;gap:8px;height:92px}
.st-cols>div{flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:3px;height:100%}
.st-cols i{display:block;width:100%;max-width:30px;min-height:3px;border-radius:5px 5px 2px 2px;background:#c9d6fb}
.st-cols .today i{background:var(--st-accent)}
.st-cols b{font-size:11px;font-weight:700}
.st-cols em{font-style:normal;font-size:11px;color:var(--st-ink-3)}
.st-chips{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 10px}
.st-chip{height:28px;padding:0 12px;border:1px solid var(--st-line);border-radius:999px;background:var(--st-surface);color:var(--st-ink-2);font-size:12.5px;font-weight:600;cursor:pointer;transition:background .15s,border-color .15s}
.st-chip:hover{border-color:#bfcbe2}
.st-chip[aria-pressed=true]{background:var(--st-ink);border-color:var(--st-ink);color:#fff}
.st-chip small{margin-left:6px;opacity:.7;font-size:11.5px;font-weight:600}
.st-daily{display:flex;align-items:flex-end;gap:4px;height:150px;padding:6px 4px 0}
.st-daily>div{flex:1;min-width:5px;height:100%;display:flex;flex-direction:column;justify-content:flex-end}
.st-daily i{display:block;width:100%}
.st-daily i:first-child{border-radius:4px 4px 0 0}
.st-daily-x{display:flex;gap:4px;padding:4px 4px 0;color:var(--st-ink-3);font-size:11px}
.st-daily-x span{flex:1;min-width:5px;text-align:center;white-space:nowrap}
.st-switch{display:flex;gap:12px;align-items:flex-start;cursor:pointer}
.st-switch input{margin-top:3px;width:16px;height:16px;accent-color:var(--st-accent)}
.st-foot-opt{display:flex;gap:8px;align-items:center;color:var(--st-ink-2);font-size:12.5px;cursor:pointer}
@media (max-width:900px){.st-hero{grid-template-columns:1fr}.st-hero-chart{border-left:0;border-top:1px solid var(--st-line-soft)}}

@container (min-width:1090px){th.st-col-ref,td.st-col-ref{display:table-cell}}
@container (max-width:940px){
  .st-table thead{display:none}
  .st-table,.st-table tbody{display:block}
  .st-table tbody tr{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:8px 10px;padding:12px 14px;border-bottom:1px solid var(--st-line-soft)}
  .st-table tbody tr:last-child{border-bottom:0}
  .st-table td{display:block;padding:0;border:0;white-space:normal}
  .st-table td:nth-child(1){grid-column:1;grid-row:1}
  .st-table td:nth-child(6){grid-column:2;grid-row:1}
  .st-table td:nth-child(3){grid-column:1/-1;grid-row:2}
  .st-table td:nth-child(4){grid-column:1;grid-row:3}
  .st-table td:nth-child(5){grid-column:2;grid-row:3;text-align:right}
  .st-table td.st-col-ref{display:none}
  .st-pill{max-width:100%}
}
@media (max-width:560px){
  .st-d-foot{flex-wrap:wrap}
  .st-foot-opt{flex:1 1 100%;order:-1}
  .st-d-foot .st-btn{flex:1}
}
.st-d-foot .st-btn{white-space:nowrap}
@media (prefers-reduced-motion:reduce){.st *,.st-scrim,.st-drawer{animation:none!important;transition:none!important}}
`;
