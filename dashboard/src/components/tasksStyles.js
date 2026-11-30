// Styles of the Sales team portal (Tasks). One scoped stylesheet; every class starts with st-.
// Direction: a desk ledger for three people who chase leads every day. Calm, exact, a little warm.
// Warm ledger paper, one deep green, and a few earth hues that each carry a meaning: amber is due, clay is overdue, slate is upcoming.
// The colour sits in the Today panel and in the data; the chrome stays quiet.
export const TASKS_CSS = `
.st{--st-bg:#fff;--st-hover:#faf9f6;--st-surface:#fff;--st-raised:#eeeadf;--st-line:rgba(58,44,20,.11);--st-line-2:rgba(58,44,20,.18);
  --st-ink:#1f1b14;--st-ink-2:#524c3d;--st-ink-3:#6f6957;--st-accent:#1f6b52;--st-accent-ink:#17543f;--st-accent-soft:rgba(31,107,82,.11);
  --st-red:#b4332b;--st-amber:#8a5a0e;--st-amber-dot:#d29a2e;--st-blue:#2f6aa3;--st-clay:#c2663a;--st-taupe:#8a806c;--st-green:#1f6b52;--st-ease:cubic-bezier(.22,1,.36,1);
  --st-mono:ui-monospace,'SF Mono','JetBrains Mono',Consolas,'Liberation Mono',monospace;
  display:grid;grid-template-columns:248px minmax(0,1fr);width:100%;height:100%;min-height:0;background:var(--st-bg);color:var(--st-ink);
  font-family:'Inter',var(--font-sans,system-ui),sans-serif;font-size:14px;line-height:20px;font-weight:400;font-variant-numeric:tabular-nums}
.st *{box-sizing:border-box}
.st svg{stroke-width:1.5}
.st ::selection{background:rgba(31,107,82,.2)}
.st button{font:inherit;color:inherit}
.st :focus-visible{outline:2px solid var(--st-accent);outline-offset:2px;border-radius:6px}

/* sidebar */
.st-side{display:flex;flex-direction:column;gap:24px;padding:16px 12px;background:var(--st-surface);border-right:1px solid var(--st-line);overflow-y:auto;min-height:0}
.st-brand{display:flex;align-items:center;gap:8px;padding:4px 8px}
.st-brand b{display:block;font-size:16px;line-height:20px;font-weight:600}
.st-brand span{display:block;color:var(--st-ink-3);font-size:12px;line-height:16px}
.st-mark{display:grid;place-items:center;color:var(--st-ink)}
.st-group{display:flex;flex-direction:column;gap:2px}
.st-group-title{padding:0 8px 8px;color:var(--st-ink-3);font-size:12px;line-height:16px}
.st-nav{display:flex;align-items:center;gap:8px;width:100%;height:32px;padding:0 8px;border:1px solid transparent;border-radius:8px;background:transparent;color:var(--st-ink-2);text-align:left;cursor:pointer;transition:background-color .15s var(--st-ease),color .15s var(--st-ease)}
.st-nav:hover{background:var(--st-raised);color:var(--st-ink)}
.st-nav[aria-selected=true],.st-nav[aria-current=true]{background:var(--st-accent-soft);border-color:rgba(31,107,82,.22);color:var(--st-accent-ink);font-weight:500}
.st-nav svg{flex:none;color:var(--st-ink-3)}
.st-nav[aria-selected=true] svg,.st-nav[aria-current=true] svg{color:var(--st-accent)}
.st-nav-count{margin-left:auto;color:var(--st-ink-3);font-family:var(--st-mono);font-size:12px;font-weight:400}
.st-nav[aria-selected=true] .st-nav-count{color:var(--st-accent-ink)}
.st-side-foot{margin-top:auto;display:flex;flex-direction:column;gap:2px;padding-top:12px;border-top:1px solid var(--st-line)}
.st-me{display:flex;align-items:center;gap:8px;padding:4px 8px 8px}
.st-me b{display:block;font-weight:500}
.st-me>div>span{display:block;color:var(--st-ink-3);font-size:12px;line-height:16px}
.st-avatar{flex:none;width:32px;height:32px;border-radius:50%;display:grid;place-items:center;background:var(--st-raised);color:var(--st-ink-2);font-size:12px;font-weight:500}
.st-avatar.sm{width:28px;height:28px;font-size:11px}
.st-avatar.lg{width:40px;height:40px;font-size:14px}

/* main */
.st-main{display:flex;flex-direction:column;min-width:0;min-height:0;overflow-y:auto;padding:24px 32px 32px}
.st-main>*{flex-shrink:0}
.st-head{display:flex;align-items:flex-end;gap:12px;flex-wrap:wrap;margin-bottom:20px}
.st-head h1{margin:0;font-size:24px;line-height:28px;font-weight:500;letter-spacing:-.01em}
.st-head p{margin:4px 0 0;color:var(--st-ink-3);font-size:13px}
.st-head-tools{display:flex;gap:8px;margin-left:auto;align-items:center;flex-wrap:wrap}
.st-search{position:relative}
.st-search svg{position:absolute;left:8px;top:50%;transform:translateY(-50%);color:var(--st-ink-3);pointer-events:none}
.st-input{height:32px;padding:0 8px;border:1px solid var(--st-line-2);border-radius:8px;background:var(--st-surface);color:var(--st-ink);font:inherit;font-size:13px}
.st-input::placeholder{color:var(--st-ink-3)}
.st-input:focus{outline:2px solid var(--st-accent);outline-offset:0;border-color:var(--st-accent)}
.st-search .st-input{padding-left:28px;width:260px}
textarea.st-input{height:auto;padding:8px;resize:vertical;width:100%;line-height:20px}
.st-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:32px;padding:0 12px;border:1px solid var(--st-line-2);border-radius:8px;background:var(--st-surface);color:var(--st-ink);font-size:13px;font-weight:500;cursor:pointer;transition:background-color .15s var(--st-ease),border-color .15s var(--st-ease),transform .15s var(--st-ease)}
.st-btn:hover:not(:disabled){background:var(--st-raised)}
.st-btn:active:not(:disabled){transform:scale(.98)}
.st-btn:disabled{opacity:.5;cursor:not-allowed}
.st-btn.primary{background:var(--st-accent);border-color:var(--st-accent);color:#fff}
.st-btn.primary:hover:not(:disabled){background:var(--st-accent-ink);border-color:var(--st-accent-ink)}
.st-btn.ghost{border-color:transparent;background:transparent;color:var(--st-ink-2)}
.st-btn.ghost:hover:not(:disabled){background:var(--st-raised)}
.st-btn.sm{height:28px;padding:0 8px}
.st-btn.icon{width:32px;padding:0}
.st-btn.sm.icon{width:28px}
.st-numrow{display:flex;align-items:center;gap:4px}
.st-spin{animation:st-spin 1s linear infinite}
@keyframes st-spin{to{transform:rotate(360deg)}}

/* summary strip */
.st-strip{display:flex;flex-wrap:wrap;margin:0 0 20px;padding:0;border:1px solid var(--st-line);border-radius:12px;background:var(--st-surface);overflow:hidden}
.st-strip>div{flex:1 1 160px;padding:12px 16px;border-right:1px solid var(--st-line)}
.st-strip>div:last-child{border-right:0}
.st-strip dt{margin:0;color:var(--st-ink-3);font-size:12px;line-height:16px}
.st-strip dd{margin:4px 0 0;display:flex;flex-wrap:wrap;align-items:baseline;gap:0 8px;font-size:24px;line-height:28px;font-weight:500}
.st-strip dd small{color:var(--st-ink-3);font-size:12px;font-weight:400}
.st-strip .is-red dd{color:var(--st-red)}
.st-dot{display:inline-block;width:8px;height:8px;margin-right:8px;border-radius:50%;background:var(--st-taupe)}
.st-dot.amber{background:var(--st-amber-dot)}.st-dot.red{background:var(--st-red)}.st-dot.blue{background:var(--st-blue)}.st-dot.green{background:var(--st-green)}

/* list */
.st-listwrap{border:1px solid var(--st-line);border-radius:12px;background:var(--st-surface);overflow:clip}
.st-scroll{container-type:inline-size;overflow:visible}
.st-panel .st-scroll{overflow-x:auto}
.st-table{width:100%;border-collapse:separate;border-spacing:0}
.st-table th.r,.st-table td.r{text-align:right}
.st-col-ref{display:none}
.st-table th{position:sticky;top:0;z-index:1;height:36px;padding:0 12px;background:var(--st-surface);border-bottom:1px solid var(--st-line-2);color:var(--st-ink-3);font-size:12px;font-weight:400;text-align:left;white-space:nowrap}
.st-table td{white-space:nowrap;height:52px;padding:0 12px;border-bottom:1px solid var(--st-line);vertical-align:middle}
.st-table tbody tr{cursor:pointer;transition:background-color .12s var(--st-ease)}
.st-table tbody tr:hover{background:var(--st-hover)}
.st-table tbody tr:last-child td{border-bottom:0}
.st-panel .st-table th,.st-panel .st-table td{height:44px;padding-left:12px;padding-right:12px}
.st-who{display:flex;align-items:center;gap:12px;min-width:0}
.st-who>div{min-width:0}
.st-who b{display:block;max-width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}
.st-who>div>span{display:block;color:var(--st-ink-3);font-family:var(--st-mono);font-size:12px;line-height:16px}
.st-two b{display:block;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:400}
.st-two span{display:block;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--st-ink-3);font-size:12px;line-height:16px}
.st-tag{display:inline-flex;align-items:center;gap:8px;max-width:200px;color:var(--st-ink-2)}
.st-tag i{flex:none;width:6px;height:6px;border-radius:50%;background:#b8b8bd}
.st-tag span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.st-tag.amber i{background:#d29a2e}
.st-tag.red i{background:var(--st-red)}
.st-tag.green i{background:var(--st-green)}
.st-late{color:var(--st-red);font-weight:500}
.st-today{color:var(--st-amber);font-weight:500}
.st-tag.blue i{background:var(--st-blue)}
.st-muted{color:var(--st-ink-3)}
.st-steps{display:flex;align-items:center;gap:8px;white-space:nowrap;color:var(--st-ink-2)}
.st-dots{display:inline-flex;gap:2px}
.st-dots i{width:6px;height:12px;border-radius:2px;background:#e1e1e4}
.st-dots i.on{background:var(--st-accent)}
.st-selbar{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:10px 14px;margin-bottom:10px;border:1px solid var(--st-line-2);border-radius:10px;background:var(--st-surface)}
.st-selbar b{font-weight:600}
.st-selbar .st-input{min-width:140px}
.st-grid td.st-log{min-width:230px;max-width:320px;font-size:12.5px;line-height:18px}
.st-mail-body{flex:1;min-height:0;overflow-y:auto;padding:20px 24px 24px}
.st-mail-body .st-facts{grid-template-columns:repeat(3,minmax(0,1fr))}
.st-click{cursor:pointer}
.st-click:hover td{background:var(--st-hover)}
.st-click:focus-visible{outline:2px solid var(--st-accent);outline-offset:-2px}
.st-mailbody{margin:20px 0 0;padding:14px 16px;border:1px solid var(--st-line);border-radius:10px;background:var(--st-surface);font:inherit;font-size:14px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere;}
.st-clamp{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;white-space:normal;overflow-wrap:anywhere}
.st .rf-h{white-space:nowrap}
.st .rf-btn{color:var(--st-ink-3)}
.st .rf-btn.on{color:#fff}
.st .rf-pop{width:264px;padding:10px;border:1px solid var(--st-line-2);border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.14)}
.st .rf-pop input[type=search]{box-sizing:border-box;width:100%;height:32px;padding:0 10px;border:1px solid var(--st-line-2);border-radius:8px;background:var(--st-surface);color:var(--st-ink);font:inherit;font-size:13px}
.st .rf-pop input[type=search]:focus{outline:2px solid var(--st-accent);outline-offset:0;border-color:var(--st-accent)}
.st .rf-pop .la-btn{height:28px;padding:0 10px;border:1px solid var(--st-line-2);border-radius:8px;background:var(--st-surface);color:var(--st-ink);font:inherit;font-size:12.5px;cursor:pointer}
.st .rf-pop .la-btn:hover{background:var(--st-hover)}
.st .rf-opts{margin-top:8px}
.st .rf-opt{font-size:13px;color:var(--st-ink)}
.st .rf-opt input{accent-color:var(--st-accent)}
.st .rf-pop .la-note{font-size:13px;color:var(--st-ink-3)}
.st-check{width:16px;height:16px;cursor:pointer;accent-color:var(--st-accent)}
.st-table th.sel,.st-table td.sel{width:36px;padding-left:12px;padding-right:0}
.st-more{display:flex;justify-content:center;padding:12px;border-top:1px solid var(--st-line)}

/* empty + loading */
.st-empty{display:grid;place-items:center;gap:4px;padding:48px 24px;text-align:center;color:var(--st-ink-3)}
.st-empty svg{color:var(--st-ink-3);margin-bottom:8px}
.st-empty b{color:var(--st-ink);font-size:14px;font-weight:500}
.st-empty p{margin:0;max-width:380px}
.st-skel{display:grid;gap:1px;background:var(--st-line)}
.st-skel i{display:block;height:52px;background:var(--st-surface)}
.st-alert{margin:0 0 16px;padding:12px;border:1px solid rgba(180,51,43,.3);border-radius:8px;background:rgba(180,51,43,.06);color:#8f2119}

/* drawer */
.st-scrim{position:fixed;inset:0;z-index:70;display:flex;justify-content:flex-end;background:rgba(23,23,23,.3);animation:st-fade .2s var(--st-ease)}
.st-drawer{display:flex;flex-direction:column;width:min(480px,100%);height:100%;background:var(--st-surface);border-left:1px solid var(--st-line);box-shadow:0 8px 24px rgba(0,0,0,.06);animation:st-slide .24s var(--st-ease)}
@keyframes st-fade{from{opacity:0}to{opacity:1}}
@keyframes st-slide{from{transform:translateX(12px);opacity:0}to{transform:none;opacity:1}}
.st-d-head{display:flex;align-items:center;gap:12px;padding:16px 20px;border-bottom:1px solid var(--st-line)}
.st-d-head h2{margin:0;font-size:16px;line-height:20px;font-weight:500}
.st-d-head .st-phone{display:flex;align-items:center;gap:4px;margin-top:2px;color:var(--st-ink-2);font-family:var(--st-mono);font-size:13px}
.st-d-body{flex:1;min-height:0;overflow-y:auto;padding:20px;display:grid;gap:24px;align-content:start}
.st-d-foot{display:flex;gap:8px;align-items:center;justify-content:space-between;padding:12px 20px;border-top:1px solid var(--st-line);background:var(--st-hover)}
/* the lead window: a large floating window in the middle of the screen (the side drawer above is still used by the mail screen) */
.st-scrim.center{align-items:center;justify-content:center;padding:24px}
.st-modal{display:flex;flex-direction:column;width:min(1240px,100%);height:min(920px,100%);overflow:hidden;border:1px solid var(--st-line);border-radius:16px;background:var(--st-surface);box-shadow:0 24px 64px rgba(0,0,0,.22);animation:st-pop .22s var(--st-ease)}
@keyframes st-pop{from{transform:translateY(8px) scale(.985);opacity:0}to{transform:none;opacity:1}}
.st-modal .st-d-head{gap:16px;padding:20px 24px}
.st-modal .st-d-head h2{font-size:20px;line-height:28px}
.st-modal .st-d-foot{padding:12px 24px}
.st-d-sub{margin:0;color:var(--st-ink-3);font-size:13px;line-height:20px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.st-m-body{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1.15fr) minmax(340px,.85fr)}
.st-d-main,.st-d-side{min-height:0;overflow-y:auto;padding:24px;display:grid;gap:24px;align-content:start}
.st-d-side{border-left:1px solid var(--st-line);background:var(--st-hover)}
.st-d-main .st-facts{grid-template-columns:repeat(3,minmax(0,1fr))}
/* the Leads and Emails tables: wide, scrolling both ways, the lead column stays in view */
.st-gridwrap{overflow:auto;max-height:calc(100vh - 250px)}
.st-grid{border-collapse:separate;border-spacing:0;min-width:100%;font-size:13px}
.st-grid th{position:sticky;top:0;z-index:2;height:36px;padding:0 12px;background:var(--st-surface);border-bottom:1px solid var(--st-line-2);color:var(--st-ink-3);font-size:12px;font-weight:400;text-align:left;white-space:nowrap}
.st-grid td{height:44px;max-width:280px;padding:0 12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;border-bottom:1px solid var(--st-line);vertical-align:middle}
.st-grid th.stick,.st-grid td.stick{position:sticky;left:0;z-index:3;background:var(--st-surface);border-right:1px solid var(--st-line)}
.st-grid th.stick{z-index:4}
.st-grid td.edit{cursor:text}
.st-grid td.edit:hover{background:var(--st-hover)}
.st-grid td.edit .st-input{width:100%;min-width:180px}
.st-grid th.adm,.st-grid td.adm{background:var(--st-raised)}
.st-link{padding:0;border:0;background:none;color:var(--st-ink);font:inherit;font-weight:500;cursor:pointer;text-align:left}
.st-link:hover{text-decoration:underline}
.st-form{display:grid;grid-template-columns:1fr 1fr;gap:12px 16px;margin:0 0 12px}
.st-form .st-label{display:grid;gap:4px;color:var(--st-ink-2);font-size:12px}
.st-form .st-label.wide{grid-column:1/-1}
.st-form .st-input{width:100%}
.st-tpl{padding:16px 0;border-top:1px solid var(--st-line)}
@media (max-width:700px){.st-form{grid-template-columns:1fr}}
.st-mail .st-hint{margin:0 0 10px}
.st-mail-done{display:flex;gap:8px;align-items:flex-start;margin:0;color:var(--st-ink-2);font-size:13px}
.st-facts{display:grid;grid-template-columns:1fr 1fr;gap:16px 24px;margin:0}
.st-facts dt{color:var(--st-ink-3);font-size:12px;line-height:16px}
.st-facts dd{margin:4px 0 0}
.st-facts .wide{grid-column:1/-1}
.st-sec h3{margin:0 0 8px;font-size:13px;font-weight:500;color:var(--st-ink-2)}
.st-note{margin:0;padding:12px;border-radius:8px;background:var(--st-raised);color:var(--st-ink-2);white-space:pre-wrap;font-size:13px}
.st-details summary{cursor:pointer;color:var(--st-ink-2);font-size:13px}
.st-details summary:hover{color:var(--st-ink)}
.st-timeline{display:grid;margin:0;padding:0;list-style:none;max-height:170px;overflow:auto}
.st-timeline li{position:relative;padding:0 0 12px 16px;font-size:13px}
.st-timeline li::before{content:"";position:absolute;left:0;top:7px;width:5px;height:5px;border-radius:50%;background:var(--st-ink-3)}
.st-timeline li::after{content:"";position:absolute;left:2px;top:16px;bottom:-4px;width:1px;background:var(--st-line-2)}
.st-timeline li:last-child::after{display:none}
.st-timeline time{display:block;color:var(--st-ink-3);font-size:12px;line-height:16px}
.st-options{display:grid;gap:8px;margin:0;padding:0;border:0}
.st-opt{position:relative;display:flex;gap:12px;align-items:flex-start;padding:12px;border:1px solid var(--st-line-2);border-radius:8px;background:var(--st-surface);cursor:pointer;transition:border-color .15s var(--st-ease),background-color .15s var(--st-ease)}
.st-opt:hover{background:var(--st-hover)}
.st-opt input{position:absolute;opacity:0;pointer-events:none}
.st-opt:has(input:checked){border-color:var(--st-accent);background:var(--st-accent-soft);box-shadow:0 0 0 1px var(--st-accent) inset}
.st-opt:has(input:focus-visible){outline:2px solid var(--st-accent);outline-offset:2px}
.st-opt-ico{flex:none;display:grid;place-items:center;width:16px;height:20px;color:var(--st-ink-3)}
.st-opt[data-kind=dead] .st-opt-ico{color:#6f6957}
.st-opt[data-kind=not_responding] .st-opt-ico{color:#b7791f}
.st-opt[data-kind=positive] .st-opt-ico{color:var(--st-green)}
.st-opt[data-kind=other] .st-opt-ico{color:var(--st-blue)}
.st-opt[data-kind=converted] .st-opt-ico{color:#0f7a4f}
.st-opt[data-kind=converted]:has(input:checked){border-color:#0f7a4f;background:rgba(15,122,79,.09);box-shadow:0 0 0 1px #0f7a4f inset}
.st-opt[data-kind=closed] .st-opt-ico{color:var(--st-taupe)}
.st-opt[data-kind=dead]:has(input:checked){border-color:#6f6957;background:rgba(111,105,87,.09);box-shadow:0 0 0 1px #6f6957 inset}
.st-opt[data-kind=not_responding]:has(input:checked){border-color:#b7791f;background:rgba(183,121,31,.10);box-shadow:0 0 0 1px #b7791f inset}
.st-opt[data-kind=other]:has(input:checked){border-color:var(--st-blue);background:rgba(47,106,163,.08);box-shadow:0 0 0 1px var(--st-blue) inset}
.st-opt[data-kind=closed]:has(input:checked){border-color:var(--st-taupe);background:rgba(138,128,108,.12);box-shadow:0 0 0 1px var(--st-taupe) inset}
.st-opt b{display:block;font-weight:500}
.st-opt span.h{display:block;color:var(--st-ink-3);font-size:12px;line-height:16px}
.st-other{display:grid;gap:8px;margin-top:4px}
.st-preview{display:flex;align-items:center;gap:8px;margin:0;padding:8px 12px;border-radius:8px;background:var(--st-accent-soft);color:var(--st-accent-ink);font-weight:500}
.st-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.st-table td.c-act .st-row{flex-wrap:nowrap}
.st-listwrap .st-table th,.st-listwrap .st-table td{padding-left:10px;padding-right:10px}
.st-label{font-size:13px;color:var(--st-ink-2)}

/* admin */
.st-seg{display:inline-flex;max-width:100%;overflow-x:auto;scrollbar-width:none;padding:2px;border-radius:8px;background:var(--st-raised);border:1px solid var(--st-line)}
.st-seg button{display:inline-flex;align-items:center;gap:8px;height:28px;padding:0 12px;border:0;border-radius:6px;background:transparent;color:var(--st-ink-2);font-size:13px;cursor:pointer;transition:background-color .15s var(--st-ease),color .15s var(--st-ease)}
.st-seg::-webkit-scrollbar{display:none}
.st-seg button{flex:none;white-space:nowrap}
.st-seg button:hover{color:var(--st-ink)}
.st-seg button[aria-pressed=true]{background:var(--st-surface);color:var(--st-ink);font-weight:500;box-shadow:0 1px 2px rgba(0,0,0,.06)}
.st-panel{margin-bottom:20px;border:1px solid var(--st-line);border-radius:12px;background:var(--st-surface);overflow:hidden}
.st-panel>header{display:flex;align-items:baseline;gap:12px;padding:12px 16px;border-bottom:1px solid var(--st-line)}
.st-panel>header h3{margin:0;font-size:14px;font-weight:500}
.st-panel>header p{margin:0;color:var(--st-ink-3);font-size:12px}
.st-panel>.st-body{padding:16px}
.st-bar{display:flex;height:8px;border-radius:4px;overflow:hidden;background:var(--st-raised);min-width:140px}
.st-bar i{display:block;height:100%}
.st-ask{display:flex;gap:16px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin:0 0 20px;padding:12px 16px;border:1px solid var(--st-line-2);border-radius:12px;background:var(--st-surface)}
.st-ask b{display:block;font-weight:500}
.st-ask span{color:var(--st-ink-3);font-size:13px}
.st-bar .c5{background:#b8ad94}
.st-bar .c6{background:#0f7a4f}
.st-bar .c1{background:#6f6957}.st-bar .c2{background:#d29a2e}.st-bar .c3{background:var(--st-accent)}.st-bar .c4{background:#5b8fc2}
.st-legend{display:flex;gap:16px;flex-wrap:wrap;color:var(--st-ink-3);font-size:12px}
.st-legend i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:8px;vertical-align:0}
.st-setting{display:grid;gap:8px;max-width:520px}
.st-hol{display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--st-line)}
.st-hint{margin:0;color:var(--st-ink-3);font-size:13px}

/* today */
.st-hero{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(240px,1fr);margin-bottom:20px;border:1px solid var(--st-line);border-radius:12px;background:var(--st-surface);overflow:hidden}
.st-hero-main{display:grid;gap:12px;align-content:start;padding:20px}
.st-hero-main h2{margin:0;font-size:16px;line-height:20px;font-weight:500}
.st-hero-main p{margin:0;color:var(--st-ink-2)}
.st-progress{height:4px;border-radius:2px;background:var(--st-raised);overflow:hidden}
.st-progress i{display:block;height:100%;background:var(--st-accent)}
.st-progress-meta{display:flex;justify-content:space-between;margin-top:8px;color:var(--st-ink-3);font-size:12px}
.st-hero-chart{display:grid;gap:12px;align-content:start;padding:20px;border-left:1px solid var(--st-line)}
.st-hero-chart h3{margin:0;color:var(--st-ink-3);font-size:12px;font-weight:400}
.st-cols{display:flex;align-items:flex-end;gap:8px;height:88px}
.st-cols>div{flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:4px;height:100%}
.st-cols i{display:block;width:100%;max-width:28px;min-height:2px;border-radius:2px;background:#d4d4d8}
.st-cols .today i{background:var(--st-accent)}
.st-cols b{font-family:var(--st-mono);font-size:11px;font-weight:400;color:var(--st-ink-3)}
.st-cols em{font-style:normal;font-size:11px;color:var(--st-ink-3)}
.st-chips{display:flex;gap:4px;flex-wrap:wrap;margin:0 0 12px}
.st-chip{height:28px;padding:0 8px;border:1px solid transparent;border-radius:8px;background:transparent;color:var(--st-ink-2);font-size:13px;cursor:pointer;transition:background-color .15s var(--st-ease),color .15s var(--st-ease)}
.st-chip:hover{background:var(--st-raised);color:var(--st-ink)}
.st-chip[aria-pressed=true]{background:var(--st-accent-soft);border-color:rgba(31,107,82,.28);color:var(--st-accent-ink);font-weight:500}
.st-chip small{margin-left:8px;color:var(--st-ink-3);font-family:var(--st-mono);font-size:12px;font-weight:400}
.st-hero{background:#17392f;border-color:#17392f;color:#f3efe4}
.st-hero-main h2{color:#f3efe4}
.st-hero-main p{color:#c4d6cc}
.st-hero .st-progress{background:rgba(255,255,255,.16)}
.st-hero .st-progress i{background:#8fd0b0}
.st-hero .st-progress-meta{color:#a8c4b8}
.st-hero .st-btn.primary{background:#f3efe4;border-color:#f3efe4;color:#17392f}
.st-hero .st-btn.primary:hover:not(:disabled){background:#fff;border-color:#fff}
.st-hero-chart{border-left-color:rgba(255,255,255,.14)}
.st-hero-chart h3{color:#a8c4b8}
.st-hero .st-cols i{background:rgba(255,255,255,.22)}
.st-hero .st-cols .today i{background:#f2b94b}
.st-hero .st-cols b,.st-hero .st-cols em{color:#a8c4b8}
.st-daily{display:flex;align-items:flex-end;gap:4px;height:150px;padding:4px 0 0}
.st-daily>div{flex:1;min-width:5px;height:100%;display:flex;flex-direction:column;justify-content:flex-end}
.st-daily i{display:block;width:100%}
.st-daily i:first-child{border-radius:2px 2px 0 0}
.st-daily-x{display:flex;gap:4px;padding:4px 0 0;color:var(--st-ink-3);font-family:var(--st-mono);font-size:11px}
.st-daily-x span{flex:1;min-width:5px;text-align:center;white-space:nowrap}
.st-switch{display:flex;gap:12px;align-items:flex-start;cursor:pointer}
.st-switch input{margin-top:3px;width:16px;height:16px;accent-color:var(--st-accent)}
.st-foot-opt{display:flex;gap:8px;align-items:center;color:var(--st-ink-2);font-size:13px;cursor:pointer}
.st-foot-opt input{accent-color:var(--st-accent)}
.st-d-foot .st-btn{white-space:nowrap}

@media (max-width:900px){
  .st{grid-template-columns:1fr;grid-template-rows:auto minmax(0,1fr)}
  .st-side{flex-direction:row;align-items:center;gap:4px;padding:8px 12px;border-right:0;border-bottom:1px solid var(--st-line);overflow-x:auto;overflow-y:hidden;scrollbar-width:none}
  .st-side::-webkit-scrollbar{display:none}
  .st-brand,.st-group-title,.st-side-foot .st-me{display:none}
  .st-group{flex-direction:row}
  .st-nav{white-space:nowrap;width:auto}
  .st-side-foot{margin:0;flex-direction:row;border:0;padding:0}
  .st-main{padding:16px 16px 32px}
  .st-search .st-input{width:100%}
  .st-head-tools{margin-left:0;width:100%}
  .st-search{flex:1}
  .st-scroll{overflow-x:auto}
  .st-hero{grid-template-columns:1fr}
  .st-hero-chart{border-left:0;border-top:1px solid rgba(255,255,255,.14)}
  .st-strip{display:grid;grid-template-columns:1fr 1fr}
  .st-strip>div{border-right:0;border-bottom:1px solid var(--st-line)}
  .st-strip>div:nth-child(odd){border-right:1px solid var(--st-line)}
  .st-strip>div:nth-last-child(-n+2){border-bottom:0}
  .st-hero-main,.st-hero-chart{padding:16px}
}
@media (max-width:900px){
  .st-scrim.center{padding:0}
  .st-modal{width:100%;height:100%;border-radius:0}
  .st-m-body{grid-template-columns:1fr;overflow-y:auto}
  .st-d-main,.st-d-side{overflow:visible}
  .st-d-side{border-left:0;border-top:1px solid var(--st-line)}
  .st-d-main .st-facts{grid-template-columns:1fr 1fr}
}
@media (max-width:560px){
  .st-head-tools{margin-left:0;width:100%}
  .st-head-tools .st-search{flex:1 1 100%}
  .st-head-tools .st-search .st-input{width:100%}
  .st-d-foot{flex-wrap:wrap}
  .st-foot-opt{flex:1 1 100%;order:-1}
  .st-d-foot .st-btn{flex:1}
}
@container (min-width:1090px){th.st-col-ref,td.st-col-ref{display:table-cell}}
@container (max-width:940px){
  .st-listwrap .st-table thead{display:none}
  .st-listwrap .st-table,.st-listwrap .st-table tbody{display:block}
  .st-listwrap .st-table tbody tr{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:8px 12px;padding:12px 16px;border-bottom:1px solid var(--st-line)}
  .st-listwrap .st-table tbody tr:last-child{border-bottom:0}
  .st-listwrap .st-table td{display:block;height:auto;padding:0;border:0;white-space:normal}
  .st-listwrap .st-table td.sel{grid-column:1;grid-row:1;width:auto}
  .st-listwrap .st-table td.c-lead{grid-column:2/-1;grid-row:1}
  .st-listwrap .st-table td.c-comment{grid-column:2/-1;grid-row:2}
  .st-listwrap .st-table td.c-step{grid-column:2;grid-row:3}
  .st-listwrap .st-table td.c-due{grid-column:3;grid-row:3;text-align:right}
  .st-listwrap .st-table td.c-act{grid-column:2/-1;grid-row:4}
  .st-listwrap .st-table td.st-col-ref,.st-listwrap .st-table td.c-extra{display:none}
  .st-tag{max-width:100%}
}
.st-queue-filters{flex-wrap:wrap;margin-bottom:14px}
.st-queue-filters .st-label{display:flex;align-items:center;gap:8px}
.st-queue-outcomes{display:flex;flex-wrap:wrap;gap:8px 16px;list-style:none;margin:0 0 16px;padding:0}
.st-queue-outcomes b{margin-left:4px}
.st-queue-comments summary{cursor:pointer}
.st-queue-comments ul{list-style:none;margin:6px 0;padding:0;white-space:normal}
.st-queue-comments li{display:grid;gap:2px;margin:6px 0}
.st-queue-comments small{font-size:11px}
@media (prefers-reduced-motion:reduce){.st *,.st-scrim,.st-drawer,.st-modal{animation:none!important;transition:none!important}}
`;
