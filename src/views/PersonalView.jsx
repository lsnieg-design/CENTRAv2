import {
  normalizeAppConfig,
  getInstitutionName,
  INSTITUTION_MODES
} from '../config';
import React, { useState, useEffect } from 'react';
import { 
  Calendar as CalendarIcon, CheckSquare, Settings, User, FileText, CheckCircle, 
  Download, RefreshCw, Plus, Trash2, Users, AlertCircle, LogOut, Briefcase, 
  Lock, List, Grid, ChevronLeft, ChevronRight, Bell, Check, HelpCircle, Mail, Camera, MapPin, 
  Send, Key, Filter, LayoutDashboard, Link as LinkIcon, ExternalLink, Zap,
  AlertTriangle, Clock, Shield, Crown, Activity, Share, PlusSquare, 
  Smartphone, GraduationCap, Search, X, UploadCloud, PieChart, Eye, Edit3, Trophy,
  Folder, MessageSquare, Globe, BookOpen, Lightbulb, ChevronDown, PlusCircle, Printer,
  AlignLeft, AlignCenter, AlignRight, AlignJustify, Phone, CheckCircle2, Clock3, UserCheck,
  ChevronUp
} from 'lucide-react';
import { 
  doc, setDoc, updateDoc, collection, query, orderBy, onSnapshot, 
  addDoc, serverTimestamp, where, deleteDoc, deleteField, writeBatch 
} from 'firebase/firestore';
import { COLLECTIONS } from '../data/collections';
import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword, sendPasswordResetEmail, signOut as signOutAuth, deleteUser } from 'firebase/auth';
import * as XLSX from 'xlsx';

const getStaffImportAuth = () => {
  const baseApp = getApps().length ? getApp() : null;
  if (!baseApp) throw new Error('No se encontró la aplicación de Firebase.');
  const secondaryApp = getApps().find(app => app.name === 'centra-staff-import-auth')
    || initializeApp(baseApp.options, 'centra-staff-import-auth');
  return getAuth(secondaryApp);
};

const normalizeStaffDni = value => String(value || '').replace(/\D/g, '');
const normalizeStaffName = value => String(value || '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const makeStaffUsername = (firstName, lastName) => {
  const first = normalizeStaffName(firstName).replace(/[^a-z0-9]/g, '');
  const last = normalizeStaffName(lastName).replace(/[^a-z0-9]/g, '');
  return (first && last ? `${first}.${last}` : first || last).slice(0, 40);
};




const STAFF_SCHEDULE_COLORS = ['#dbeafe', '#dcfce7', '#fce7f3', '#fef3c7', '#ede9fe', '#cffafe', '#ffedd5', '#e2e8f0'];
const scheduleMinutes = (value) => {
  if (!value || !/^\d{2}:\d{2}$/.test(value)) return 0;
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
};
const scheduleHours = (blocks = []) => blocks.reduce((sum, block) => {
  const start = scheduleMinutes(block.startTime);
  const end = scheduleMinutes(block.endTime);
  return sum + (end > start ? end - start : 0);
}, 0) / 60;

function StaffScheduleGrid({ db, appId, staff, weekdays, canEdit, onBack, institutionConfig }) {
  const [editing, setEditing] = useState(null);
  const [draftBlocks, setDraftBlocks] = useState([]);
  const [saving, setSaving] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [filterRole, setFilterRole] = useState('all');
  const [feedback, setFeedback] = useState('');
  const [printPersonId, setPrintPersonId] = useState('');
  const [calendarMode, setCalendarMode] = useState(false);

  const activeStaff = staff.filter(person => person.active !== false && !person.fechaEgreso && !person.baja && !person.fechaBaja);
  const roles = [...new Set(activeStaff.map(person => person.role || person.cargo1_role).filter(Boolean))].sort((a,b) => a.localeCompare(b, 'es'));
  const visibleStaff = activeStaff.filter(person => {
    const fullName = `${person.lastName || ''} ${person.firstName || ''}`.toLowerCase();
    const matchesText = !filterText || fullName.includes(filterText.toLowerCase());
    const matchesRole = filterRole === 'all' || (person.role || person.cargo1_role) === filterRole;
    return matchesText && matchesRole;
  });
  const getBlocks = (person, day) => (Array.isArray(person.scheduleBlocks) ? person.scheduleBlocks : []).filter(block => block.day === day).sort((a,b) => a.startTime.localeCompare(b.startTime));
  const getDayHours = (person, day) => scheduleHours(getBlocks(person, day));
  const selectedPrintPerson = visibleStaff.find(person => person.id === printPersonId) || activeStaff.find(person => person.id === printPersonId);
  const primary = institutionConfig?.primaryColor || '#6d28d9';
  const secondary = institutionConfig?.secondaryColor || '#f97316';
  const institutionName = institutionConfig?.institutionName || getInstitutionName(institutionConfig) || 'Institución';
  const printTitle = institutionConfig?.portalTitle || institutionConfig?.appName || institutionName;
  const logo = institutionConfig?.logoUrl || '/icon-192.png';
  const year = institutionConfig?.schoolYear || new Date().getFullYear();
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

  const openEditor = (person, day) => {
    setEditing({ personId: person.id, day });
    setDraftBlocks(getBlocks(person, day).map((block, index) => ({ ...block, id: block.id || `${day}-${index}` })));
    setFeedback('');
  };
  const addBlock = () => setDraftBlocks(current => [...current, { id: `block-${Date.now()}-${current.length}`, day: editing.day, startTime: '08:00', endTime: '12:00', activity: '' }]);
  const updateBlock = (id, field, value) => setDraftBlocks(current => current.map(block => block.id === id ? { ...block, [field]: value } : block));
  const removeBlock = id => setDraftBlocks(current => current.filter(block => block.id !== id));
  const saveSchedule = async () => {
    const person = activeStaff.find(item => item.id === editing?.personId);
    if (!person || !db || !appId) return;
    const ordered = [...draftBlocks].sort((a,b) => a.startTime.localeCompare(b.startTime));
    for (const block of ordered) {
      if (!block.startTime || !block.endTime || scheduleMinutes(block.endTime) <= scheduleMinutes(block.startTime)) {
        setFeedback('Revisá los horarios: la hora de finalización debe ser posterior a la de inicio.'); return;
      }
    }
    for (let i = 1; i < ordered.length; i += 1) {
      if (scheduleMinutes(ordered[i].startTime) < scheduleMinutes(ordered[i - 1].endTime)) {
        setFeedback('Hay bloques superpuestos. Corregilos antes de guardar.'); return;
      }
    }
    const existing = Array.isArray(person.scheduleBlocks) ? person.scheduleBlocks : [];
    const nextBlocks = [...existing.filter(block => block.day !== editing.day), ...ordered.map(block => ({ ...block, day: editing.day }))];
    const weeklyHours = scheduleHours(nextBlocks).toFixed(2).replace(/\.00$/, '').replace(/0$/, '');
    setSaving(true); setFeedback('');
    try {
      const base = ['artifacts', appId, 'public', 'data'];
      const batch = writeBatch(db);
      batch.update(doc(db, ...base, 'staff_records', person.id), { scheduleBlocks: nextBlocks, weeklyHours, updatedAt: serverTimestamp() });
      batch.set(doc(db, ...base, COLLECTIONS.STAFF_PROFILES, person.id), { scheduleBlocks: nextBlocks, weeklyHours, updatedAt: serverTimestamp() }, { merge: true });
      await batch.commit();
      setEditing(null);
      setFeedback(`Horario de ${person.firstName || ''} ${person.lastName || ''} guardado.`.trim());
    } catch (error) {
      console.error('No se pudo guardar el horario', error);
      setFeedback(`No se pudo guardar: ${error.message}`);
    } finally { setSaving(false); }
  };

  const openPrintWindow = html => {
    const win = window.open('', '_blank');
    if (!win) { alert('Permití las ventanas emergentes para imprimir.'); return; }
    win.document.open(); win.document.write(html); win.document.close();
    const images = Array.from(win.document.images);
    Promise.all(images.map(img => img.complete ? Promise.resolve() : new Promise(resolve => { img.onload = resolve; img.onerror = resolve; })))
      .then(() => { win.focus(); win.print(); });
  };
  const printStyles = `
    @page{size:landscape;margin:12mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:${escapeHtml(institutionConfig?.textColor || '#1e293b')};margin:0;font-size:10px}
    .brand{display:flex;align-items:center;gap:16px;border-bottom:3px solid ${escapeHtml(primary)};padding:0 0 12px;margin-bottom:18px}
    .brand img{width:66px;height:66px;object-fit:contain}.brand-main{flex:1}.brand h1{font-size:19px;margin:0;color:${escapeHtml(primary)}}.brand p{margin:4px 0 0;color:#64748b;font-size:10px}.year{font-weight:bold;color:${escapeHtml(secondary)}}
    h2{font-size:16px;margin:0 0 12px;color:${escapeHtml(primary)}}table{width:100%;border-collapse:collapse}th,td{border:1px solid #cbd5e1;padding:8px;text-align:left;vertical-align:top}th{background:${escapeHtml(institutionConfig?.backgroundColor || '#f1f5f9')};color:${escapeHtml(institutionConfig?.textColor || '#1e293b')}}.muted{color:#64748b}.footer{border-top:1px solid #cbd5e1;margin-top:18px;padding-top:8px;color:#64748b;font-size:8px;text-align:right}
    .summary{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:0 0 16px}.metric{border:1px solid #cbd5e1;border-top:3px solid ${escapeHtml(primary)};padding:9px}.metric b{display:block;font-size:15px;color:${escapeHtml(primary)}}.metric span{font-size:8px;text-transform:uppercase;color:#64748b}
    .day-block{display:block;margin:2px 0;padding:3px 5px;border-radius:3px;background:${escapeHtml(institutionConfig?.backgroundColor || '#f8fafc')}}
    @media print{.page-break{break-before:page}}
  `;
  const printHeader = subtitle => `<header class="brand">${institutionConfig?.document?.showLogo !== false ? `<img src="${escapeHtml(logo)}" alt="Logo institucional">` : ''}<div class="brand-main"><h1>${escapeHtml(printTitle)}</h1><p>${escapeHtml(institutionName)}${institutionConfig?.address ? ` · ${escapeHtml(institutionConfig.address)}` : ''}</p><p>${escapeHtml(subtitle)}</p></div><div class="year">${escapeHtml(year)}</div></header>`;
  const getCalendarMetrics = () => {
    const days = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'];
    const blocks = visibleStaff.flatMap(person => (person.scheduleBlocks || []).filter(block => days.includes(block.day) && scheduleMinutes(block.endTime) > scheduleMinutes(block.startTime)).map(block => ({ ...block, person })));
    const minMinute = blocks.length ? Math.floor(Math.min(...blocks.map(block => scheduleMinutes(block.startTime))) / 60) * 60 : 8 * 60;
    const maxMinute = blocks.length ? Math.ceil(Math.max(...blocks.map(block => scheduleMinutes(block.endTime))) / 60) * 60 : 18 * 60;
    return { days, blocks, minMinute, maxMinute };
  };
  const printGrid = () => {
    const { days: printDays, blocks: validBlocks, minMinute, maxMinute } = getCalendarMetrics();
    const colorByPerson = new Map(activeStaff.map((person, index) => [person.id, STAFF_SCHEDULE_COLORS[index % STAFF_SCHEDULE_COLORS.length]]));
    const visibleHours = Math.max(1, (maxMinute - minMinute) / 60);
    // Ajusta la escala según la amplitud horaria para que toda la semana entre en una sola hoja A4 apaisada.
    const hourHeight = Math.min(48, Math.max(20, 450 / visibleHours));
    const totalHeight = Math.max(hourHeight, visibleHours * hourHeight);
    const hourRows = [];
    for (let minute = minMinute; minute < maxMinute; minute += 60) {
      const top = ((minute - minMinute) / 60) * hourHeight;
      hourRows.push(`<div class="hour-line" style="top:${top}px"><span>${String(Math.floor(minute/60)).padStart(2,'0')}:00</span></div>`);
    }
    const groupedByDay = day => {
      const dayBlocks = validBlocks.filter(block => block.day === day);
      const groups = new Map();
      dayBlocks.forEach(block => {
        const activity = String(block.activity || block.activityName || block.groupName || '').trim();
        const key = `${block.startTime}|${block.endTime}|${activity.toLocaleLowerCase('es')}`;
        if (!groups.has(key)) groups.set(key, { startTime: block.startTime, endTime: block.endTime, activity, people: [] });
        groups.get(key).people.push(block.person);
      });
      return [...groups.values()];
    };
    const dayColumns = printDays.map(day => {
      const slots = groupedByDay(day).map(group => {
        const start = scheduleMinutes(group.startTime), end = scheduleMinutes(group.endTime);
        const top = ((start - minMinute) / 60) * hourHeight;
        const height = Math.max(24, ((end - start) / 60) * hourHeight - 2);
        const colors = group.people.map(person => colorByPerson.get(person.id) || '#e2e8f0');
        const background = colors.length > 1
          ? `linear-gradient(90deg,${colors.map((color,index)=>`${color} ${(index/colors.length)*100}% ${((index+1)/colors.length)*100}%`).join(',')})`
          : colors[0];
        const names = group.people.map(person => `${person.lastName || ''}, ${person.firstName || ''}`).join(' · ');
        const roles = [...new Set(group.people.map(person => person.role || person.cargo1_role).filter(Boolean))].join(' · ');
        return `<div class="person-slot" style="top:${top}px;height:${height}px;background:${background}"><b>${escapeHtml(group.activity || names)}</b><span>${escapeHtml(names)}</span><small>${escapeHtml(`${group.startTime}–${group.endTime}${roles ? ` · ${roles}` : ''}`)}</small></div>`;
      }).join('');
      return `<div class="day-column"><div class="day-heading">${day}</div><div class="day-track" style="height:${totalHeight}px">${slots || '<span class="empty-slot">Sin actividad</span>'}</div></div>`;
    }).join('');
    const legend = visibleStaff.map(person => `<span class="legend-item"><i style="background:${colorByPerson.get(person.id)}"></i>${escapeHtml(`${person.lastName || ''}, ${person.firstName || ''}`)}</span>`).join('');
    const html = `<html><head><meta charset="utf-8"><title>Planilla semanal de organización horaria</title><style>${printStyles}
      @page{size:A4 landscape;margin:6mm}.
      html,body{width:100%;margin:0;padding:0}.
      body{font-size:9px;zoom:.94}.brand{gap:10px;padding-bottom:6px;margin-bottom:8px}.brand img{width:48px;height:48px}.brand h1{font-size:16px}.brand p{font-size:8px}h2{font-size:13px;margin:0 0 6px}.legend{gap:4px 9px;margin:4px 0 6px}.legend-item{font-size:7px}.calendar{display:grid;grid-template-columns:54px repeat(5,minmax(0,1fr));gap:0;border:1px solid #cbd5e1}.calendar-hours{padding-top:29px;position:relative}.calendar-hours .hour-line{position:absolute;left:0;right:0;height:1px;border-top:1px solid #cbd5e1}.calendar-hours .hour-line span{position:absolute;top:-7px;left:3px;font-size:8px;color:#475569;background:white}.day-column{min-width:0;border-left:1px solid #cbd5e1}.day-heading{text-align:center;font-weight:bold;background:${escapeHtml(institutionConfig?.backgroundColor || '#f1f5f9')};padding:5px;border-bottom:1px solid #cbd5e1}.day-track{position:relative;background:repeating-linear-gradient(to bottom,transparent 0,transparent ${hourHeight-1}px,#dbe2ea ${hourHeight-1}px,#dbe2ea ${hourHeight}px)}.person-slot{position:absolute;left:2px;right:2px;overflow:hidden;padding:4px 5px;border-radius:4px;color:#1e293b;border:1px solid #94a3b8;box-sizing:border-box;print-color-adjust:exact;-webkit-print-color-adjust:exact}.person-slot b,.person-slot span,.person-slot small{display:block}.person-slot b{font-size:7px}.person-slot span{font-size:6px}.person-slot small{font-size:6px;color:#334155}.empty-slot{display:block;padding:8px;color:#94a3b8;font-size:8px}.legend{display:flex;flex-wrap:wrap;gap:6px 12px;margin:8px 0 10px}.legend-item{display:inline-flex;align-items:center;gap:4px;font-size:8px}.legend-item i{display:inline-block;width:8px;height:8px;border:1px solid #94a3b8;border-radius:2px}
      @media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}.brand,.legend,.calendar,.footer{break-inside:avoid;page-break-inside:avoid}}
      </style></head><body>${printHeader('Organización horaria · Planilla semanal del equipo')}<h2>Distribución semanal por franjas horarias</h2><div class="legend">${legend}</div><div class="calendar"><div class="calendar-hours" style="height:${totalHeight+29}px"><div class="day-heading">Hora</div>${hourRows.join('')}</div>${dayColumns}</div><div class="footer">${escapeHtml(institutionConfig?.document?.footer || '')} · Generado el ${new Date().toLocaleString('es-AR')}</div></body></html>`;
    openPrintWindow(html);
  };
  const printIndividual = () => {
    if (!selectedPrintPerson) { alert('Seleccioná un profesional para imprimir.'); return; }
    const person = selectedPrintPerson;
    const blocks = weekdays.map(day => `<tr><th>${escapeHtml(day)}</th><td>${getBlocks(person, day).map(block => `<span class="day-block">${escapeHtml(block.startTime)}–${escapeHtml(block.endTime)}</span>`).join('') || '—'}</td><td>${getDayHours(person, day).toFixed(2)} h</td></tr>`).join('');
    const total = scheduleHours(person.scheduleBlocks || []);
    const workDays = Array.isArray(person.workDays) ? person.workDays.join(', ') : (person.workDays || '');
    const html = `<html><head><meta charset="utf-8"><title>Organización horaria · ${escapeHtml(person.lastName)}, ${escapeHtml(person.firstName)}</title><style>${printStyles.replace('@page{size:landscape', '@page{size:portrait')} .info{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px}.info div{padding:8px;border:1px solid #cbd5e1}.info small{display:block;color:#64748b;text-transform:uppercase;font-size:8px}.info b{font-size:11px}</style></head><body>${printHeader('Organización horaria · Ficha individual')}<h2>${escapeHtml(`${person.lastName || ''}, ${person.firstName || ''}`)}</h2><div class="info"><div><small>DNI</small><b>${escapeHtml(person.dni || '—')}</b></div><div><small>Rol / función</small><b>${escapeHtml(person.role || person.cargo1_role || '—')}</b></div><div><small>Correo</small><b>${escapeHtml(person.email || '—')}</b></div><div><small>Teléfono</small><b>${escapeHtml(person.phone || '—')}</b></div><div><small>Días declarados</small><b>${escapeHtml(workDays || '—')}</b></div><div><small>Horas semanales</small><b>${total.toFixed(2)} h</b></div></div><div class="summary"><div class="metric"><b>${total.toFixed(2)} h</b><span>Total semanal</span></div><div class="metric"><b>${weekdays.filter(day=>getBlocks(person,day).length).length}</b><span>Días con actividad</span></div><div class="metric"><b>${(person.scheduleBlocks || []).length}</b><span>Bloques horarios</span></div><div class="metric"><b>${escapeHtml(person.modality || '—')}</b><span>Modalidad</span></div></div><h2>Planilla semanal individual</h2><table><thead><tr><th>Día</th><th>Bloques horarios</th><th>Total del día</th></tr></thead><tbody>${blocks}</tbody><tfoot><tr><th colspan="2">Total semanal</th><th>${total.toFixed(2)} h</th></tr></tfoot></table><div class="footer">${escapeHtml(institutionConfig?.document?.footer || '')} · Generado el ${new Date().toLocaleString('es-AR')}</div></body></html>`;
    openPrintWindow(html);
  };

  return <div className="space-y-4">
    <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 bg-white rounded-2xl border border-slate-200 p-3 sm:p-4">
      <div><div className="text-lg font-black text-slate-800">Planilla semanal del equipo</div><p className="text-xs text-slate-500 mt-1">Editá los horarios directamente en la grilla, como en una hoja de cálculo. Guardá cada celda sin abrir ventanas.</p></div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:flex xl:flex-wrap gap-2 w-full xl:w-auto"><input value={filterText} onChange={e=>setFilterText(e.target.value)} placeholder="Buscar persona…" className="w-full min-w-0 border border-slate-200 rounded-xl px-3 py-3 text-sm"/><select value={filterRole} onChange={e=>setFilterRole(e.target.value)} className="w-full min-w-0 border border-slate-200 rounded-xl px-3 py-3 text-sm"><option value="all">Todas las funciones</option>{roles.map(role=><option key={role} value={role}>{role}</option>)}</select><div className="grid grid-cols-2 rounded-xl border border-slate-200 p-1 gap-1"><button type="button" onClick={()=>setCalendarMode(false)} className={`px-3 py-1.5 rounded-lg text-xs font-bold ${!calendarMode?'bg-violet-600 text-white':'text-slate-600'}`}>Grilla editable</button><button type="button" onClick={()=>setCalendarMode(true)} className={`px-3 py-1.5 rounded-lg text-xs font-bold ${calendarMode?'bg-violet-600 text-white':'text-slate-600'}`}>Vista semanal</button></div><button onClick={printGrid} className="px-3 py-2 rounded-xl border border-slate-200 text-sm font-bold flex items-center gap-2"><Printer size={16}/> Imprimir semanal</button><button onClick={onBack} className="px-3 py-2 rounded-xl bg-violet-600 text-white text-sm font-bold">Volver al listado</button></div>
    </div>
    <div className="flex flex-col sm:flex-row gap-2 bg-white border border-slate-200 rounded-2xl p-3"><select value={printPersonId} onChange={e=>setPrintPersonId(e.target.value)} className="flex-1 border border-slate-200 rounded-xl px-3 py-2 text-sm"><option value="">Seleccionar profesional para impresión individual…</option>{activeStaff.map(person=><option key={person.id} value={person.id}>{person.lastName}, {person.firstName}</option>)}</select><button onClick={printIndividual} disabled={!selectedPrintPerson} className="px-4 py-2 rounded-xl bg-violet-600 text-white text-sm font-bold disabled:opacity-40"><Printer size={16} className="inline mr-2"/>Imprimir individual</button></div>
    {feedback && <p className="text-sm font-semibold text-violet-700" role="status">{feedback}</p>}
    {calendarMode ? (() => {
      const { days, blocks, minMinute, maxMinute } = getCalendarMetrics();
      const hourHeight = 64;
      const totalHeight = Math.max(hourHeight, ((maxMinute - minMinute) / 60) * hourHeight);
      return <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="flex flex-wrap gap-3 p-3 border-b border-slate-200">{visibleStaff.map((person,index)=><span key={person.id} className="inline-flex items-center gap-2 text-xs text-slate-600"><i className="w-3 h-3 rounded-sm" style={{backgroundColor:STAFF_SCHEDULE_COLORS[activeStaff.findIndex(p=>p.id===person.id)%STAFF_SCHEDULE_COLORS.length]}}/>{person.lastName}, {person.firstName}</span>)}</div>
        <div className="overflow-x-auto"><div className="min-w-[900px] grid" style={{gridTemplateColumns:'64px repeat(5,minmax(150px,1fr))'}}>
          <div className="border-r border-slate-200"><div className="h-11 border-b border-slate-200 bg-slate-50"/><div className="relative" style={{height:totalHeight}}>{Array.from({length:Math.ceil((maxMinute-minMinute)/60)},(_,i)=><div key={i} className="absolute left-0 right-0 text-[10px] text-slate-500 text-center -translate-y-1/2" style={{top:i*hourHeight}}>{String(Math.floor((minMinute+i*60)/60)).padStart(2,'0')}:00</div>)}</div></div>
          {days.map(day=><div key={day} className="border-r border-slate-200"><div className="h-11 flex items-center justify-center font-black text-sm bg-slate-50 border-b border-slate-200">{day}</div><div className="relative" style={{height:totalHeight,backgroundImage:'repeating-linear-gradient(to bottom, transparent 0, transparent '+(hourHeight-1)+'px, #e2e8f0 '+(hourHeight-1)+'px, #e2e8f0 '+hourHeight+'px)'}}>
            {blocks.filter(block=>block.day===day).map((block,index)=>{const personIndex=activeStaff.findIndex(p=>p.id===block.person.id);const start=scheduleMinutes(block.startTime),end=scheduleMinutes(block.endTime);const top=((start-minMinute)/60)*hourHeight;const height=Math.max(30,((end-start)/60)*hourHeight-3);return <div key={`${block.person.id}-${day}-${block.startTime}-${index}`} className="absolute left-1 right-1 rounded-lg border border-slate-300/80 p-2 overflow-hidden shadow-sm" style={{top,height,backgroundColor:STAFF_SCHEDULE_COLORS[personIndex%STAFF_SCHEDULE_COLORS.length]}}><div className="text-xs font-black text-slate-800 leading-tight">{block.activity || block.activityName || block.groupName || `${block.person.lastName}, ${block.person.firstName}`}</div><div className="text-[11px] font-bold text-slate-700 mt-1">{block.startTime}–{block.endTime}</div><div className="text-[10px] text-slate-600">{block.person.lastName}, {block.person.firstName}</div><div className="text-[10px] text-slate-600 truncate">{block.person.role || block.person.cargo1_role || 'Sin función'}</div></div>})}
          </div></div>)}
        </div></div><div className="p-3 text-xs text-slate-500 border-t border-slate-200">Cada bloque representa la duración completa del horario de esa persona. Los nombres no se repiten hora por hora.</div>
      </div>;
    })() : <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
      <div className="md:hidden p-3 space-y-3">
        {visibleStaff.map((person, personIndex) => (
          <section key={person.id} className="rounded-2xl border border-slate-200 overflow-hidden bg-white">
            <div className="px-3 py-3 bg-slate-50 border-b border-slate-200 flex items-center gap-2">
              <span className="w-2 h-10 rounded-full shrink-0" style={{backgroundColor: STAFF_SCHEDULE_COLORS[personIndex % STAFF_SCHEDULE_COLORS.length]}} />
              <div className="min-w-0 flex-1">
                <p className="font-black text-sm text-slate-800 break-words">{person.lastName || ''}, {person.firstName || ''}</p>
                <p className="text-[11px] text-slate-500">{person.role || person.cargo1_role || 'Sin función'}</p>
              </div>
              <span className="text-xs font-black text-violet-700">{scheduleHours(person.scheduleBlocks || []).toFixed(1)} h</span>
            </div>
            <div className="p-2 space-y-2">
              {weekdays.map(day => {
                const dayBlocks = getBlocks(person, day);
                const isEditingDay = editing?.personId === person.id && editing?.day === day;
                return (
                  <div key={day} className="rounded-xl border border-slate-100 p-2">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-xs font-black text-slate-700">{day}</span>
                      <span className="text-[10px] font-bold text-slate-500">{getDayHours(person, day).toFixed(1)} h</span>
                    </div>
                    {isEditingDay ? (
                      <div className="space-y-2">
                        {draftBlocks.map(block => (
                          <div key={block.id} className="rounded-lg bg-violet-50 p-2 space-y-2">
                            <div className="grid grid-cols-[1fr_1fr_32px] gap-2">
                              <label className="text-[9px] font-bold text-slate-500">Desde<input aria-label="Desde" type="time" value={block.startTime} onChange={e=>updateBlock(block.id,'startTime',e.target.value)} className="mt-1 w-full min-w-0 border border-slate-200 rounded-lg p-2 text-sm bg-white"/></label>
                              <label className="text-[9px] font-bold text-slate-500">Hasta<input aria-label="Hasta" type="time" value={block.endTime} onChange={e=>updateBlock(block.id,'endTime',e.target.value)} className="mt-1 w-full min-w-0 border border-slate-200 rounded-lg p-2 text-sm bg-white"/></label>
                              <button type="button" onClick={()=>removeBlock(block.id)} className="self-end h-10 rounded-lg bg-white text-rose-600 flex items-center justify-center" aria-label="Quitar bloque"><X size={16}/></button>
                            </div>
                            <input aria-label="Actividad, taller o grupo" placeholder="Actividad / taller / grupo" value={block.activity || block.activityName || block.groupName || ''} onChange={e=>updateBlock(block.id,'activity',e.target.value)} className="w-full border border-slate-200 rounded-lg p-2 text-sm bg-white"/>
                          </div>
                        ))}
                        <div className="grid grid-cols-2 gap-2">
                          <button type="button" onClick={addBlock} className="py-2 rounded-lg bg-white border border-violet-200 text-violet-700 text-xs font-bold"><Plus size={14} className="inline"/> Bloque</button>
                          <button type="button" onClick={saveSchedule} disabled={saving} className="py-2 rounded-lg bg-violet-600 text-white text-xs font-bold disabled:opacity-50">{saving ? 'Guardando…' : 'Guardar'}</button>
                        </div>
                        <button type="button" onClick={()=>setEditing(null)} disabled={saving} className="w-full py-2 text-xs text-slate-500">Cancelar</button>
                      </div>
                    ) : (
                      <button type="button" disabled={!canEdit} onClick={()=>openEditor(person,day)} className="w-full text-left min-h-11 disabled:cursor-default">
                        {dayBlocks.length ? dayBlocks.map((block,index)=><span key={block.id || `${block.startTime}-${index}`} className="block text-xs font-bold text-slate-700 py-1">{block.startTime}–{block.endTime}{(block.activity || block.activityName || block.groupName) ? ` · ${block.activity || block.activityName || block.groupName}` : ''}</span>) : <span className="text-xs text-slate-400">{canEdit ? '+ Agregar horario' : 'Sin horario cargado'}</span>}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ))}
        {visibleStaff.length === 0 && <p className="p-6 text-center text-sm text-slate-400">No hay personal que coincida con los filtros.</p>}
      </div>
      <div className="hidden md:block overflow-x-auto"><table className="w-full min-w-[1050px] border-collapse text-sm"><thead><tr className="bg-slate-50"><th className="sticky left-0 z-10 bg-slate-50 text-left p-3 border-b border-r border-slate-200 min-w-[190px]">Personal</th>{weekdays.map(day=><th key={day} className="p-3 border-b border-r border-slate-200 min-w-[145px] text-center">{day}</th>)}<th className="p-3 border-b border-slate-200 min-w-[100px]">Total semanal</th></tr></thead><tbody>
      {visibleStaff.map((person,index)=><tr key={person.id} className="hover:bg-slate-50/70"><th className="sticky left-0 z-[1] bg-white text-left p-3 border-b border-r border-slate-200"><div className="flex items-center gap-2"><span className="w-2.5 h-9 rounded-full shrink-0" style={{backgroundColor:STAFF_SCHEDULE_COLORS[index%STAFF_SCHEDULE_COLORS.length]}}/><span><span className="block font-black text-slate-800">{person.lastName || ''}, {person.firstName || ''}</span><span className="block text-[10px] text-slate-500 font-medium">{person.role || person.cargo1_role || 'Sin función'}</span></span></div></th>
        {weekdays.map(day=>{const blocks=getBlocks(person,day);const isEditing=editing?.personId===person.id&&editing?.day===day;return <td key={day} className="p-2 border-b border-r border-slate-200 align-top"><div className="rounded-xl p-2 min-h-[76px]" style={{backgroundColor:STAFF_SCHEDULE_COLORS[index%STAFF_SCHEDULE_COLORS.length]+'70'}}>{isEditing ? <div className="space-y-2">{draftBlocks.map(block=><div key={block.id} className="space-y-1"><div className="grid grid-cols-[1fr_1fr_26px] gap-1 items-center"><input aria-label="Desde" type="time" value={block.startTime} onChange={e=>updateBlock(block.id,'startTime',e.target.value)} className="min-w-0 w-full border border-slate-300 rounded-md px-1 py-1 text-[11px] bg-white"/><input aria-label="Hasta" type="time" value={block.endTime} onChange={e=>updateBlock(block.id,'endTime',e.target.value)} className="min-w-0 w-full border border-slate-300 rounded-md px-1 py-1 text-[11px] bg-white"/><button type="button" onClick={()=>removeBlock(block.id)} className="text-rose-600" title="Quitar bloque"><X size={15}/></button></div><input aria-label="Actividad, taller o grupo" placeholder="Actividad / taller / grupo" value={block.activity || block.activityName || block.groupName || ""} onChange={e=>updateBlock(block.id,"activity",e.target.value)} className="w-full border border-slate-300 rounded-md px-2 py-1 text-[11px] bg-white"/></div>)}<div className="flex gap-1"><button type="button" onClick={addBlock} className="flex-1 text-[10px] font-bold text-violet-700 bg-white rounded-md py-1"><Plus size={12} className="inline"/> Bloque</button><button type="button" onClick={saveSchedule} disabled={saving} className="flex-1 text-[10px] font-bold text-white bg-violet-600 rounded-md py-1 disabled:opacity-50">{saving?'…':'Guardar'}</button></div><button type="button" onClick={()=>setEditing(null)} disabled={saving} className="w-full text-[10px] text-slate-500">Cancelar</button></div> : <button type="button" disabled={!canEdit} onClick={()=>openEditor(person,day)} className="w-full text-left min-h-[58px] disabled:cursor-default">{blocks.length ? blocks.map((block,i)=><span key={block.id || `${block.startTime}-${i}`} className="block text-[11px] font-bold text-slate-700 whitespace-nowrap">{block.startTime} – {block.endTime}</span>) : <span className="text-xs text-slate-400">{canEdit ? '+ Agregar' : '—'}</span>}<span className="block mt-1 pt-1 border-t border-slate-300/60 text-[10px] font-black text-slate-600">{getDayHours(person,day).toFixed(2)} h</span></button>}</div></td>})}
        <td className="p-3 border-b border-slate-200 text-center font-black text-slate-700">{scheduleHours(person.scheduleBlocks || []).toFixed(2)} h</td></tr>)}
      {visibleStaff.length===0 && <tr><td colSpan={weekdays.length+2} className="p-8 text-center text-sm text-slate-400">No hay personal que coincida con los filtros.</td></tr>}
      </tbody></table></div>
      <div className="p-3 bg-slate-50 border-t border-slate-200 text-xs text-slate-500">{visibleStaff.length} personas · Horas por día y totales calculados automáticamente. Seleccioná una celda para editarla en línea.</div>
    </div>}
  </div>;
}


export function PersonalView({ user, db, appId }) {
  const [staffList, setStaffList] = useState([]);
  const [students, setStudents] = useState([]);
  const [users, setUsers] = useState([]);

  // La configuración institucional es la única fuente de verdad para Personal.
  // Se carga desde Firestore y se actualiza en tiempo real.
  const [institutionConfig, setInstitutionConfig] = useState(() => normalizeAppConfig({}));
  const [showScheduleView, setShowScheduleView] = useState(false);

  useEffect(() => {
    if (!db || !appId) return undefined;

    const configRef = doc(
      db,
      'artifacts',
      appId,
      'public',
      'data',
      'config',
      'institution'
    );

    const unsubscribe = onSnapshot(
      configRef,
      (snap) => {
        if (!snap.exists()) return;
        setInstitutionConfig(normalizeAppConfig(snap.data()));
      },
      (error) => {
        console.warn(
          'No se pudo cargar la configuración institucional en Personal:',
          error
        );
      }
    );

    return () => unsubscribe();
  }, [db, appId]);

  const institutionMode = institutionConfig?.institutionMode || INSTITUTION_MODES.SCHOOL;
  const isSchool = institutionMode === INSTITUTION_MODES.SCHOOL;
  const isDayCenter = institutionMode === INSTITUTION_MODES.DAY_CENTER;
  const isClinic = institutionMode === INSTITUTION_MODES.CLINIC;
  const isNonSchool = !isSchool;

  // Roles y turnos salen exclusivamente de la configuración institucional.
  const roleOptions = (
    Array.isArray(institutionConfig?.roles)
      ? institutionConfig.roles
      : []
  )
    .map((role, index) => {
      if (typeof role === 'string') return role.trim();

      return (
        role?.name ||
        role?.shortName ||
        role?.label ||
        role?.id ||
        `Rol ${index + 1}`
      ).trim();
    })
    .filter(Boolean)
    .filter(
      (role, index, arr) =>
        arr.indexOf(role) === index
    );

  const turnOptions = (
    Array.isArray(institutionConfig?.turns)
      ? institutionConfig.turns
      : []
  )
    .map((turn, index) => {
      if (typeof turn === 'string') {
        return {
          id: turn,
          name: turn
        };
      }

      return {
        id:
          turn?.name ||
          turn?.shortName ||
          turn?.id ||
          `turno_${index + 1}`,

        name:
          turn?.shortName ||
          turn?.name ||
          turn?.label ||
          `Turno ${index + 1}`
      };
    })
    .filter(turn => turn.name);

  const [staffFilterText, setStaffFilterText] = useState('');
  const [filters, setFilters] = useState({ modality: 'all', roles: [], turn: 'all', subsidized: 'all' });
  
  const [viewingStaff, setViewingStaff] = useState(null);
  const [viewingStaffTab, setViewingStaffTab] = useState('personales');
  const [showStaffForm, setShowStaffForm] = useState(false);
  const [showBulkImport, setShowBulkImport] = useState(false);
  const [editingStaff, setEditingStaff] = useState(null);
  const [showAbsenceForm, setShowAbsenceForm] = useState(false);
  const [selectedStaffForAbsence, setSelectedStaffForAbsence] = useState(null);
  const [absenceDate, setAbsenceDate] = useState(new Date().toISOString().split('T')[0]);
  const [absenceCode, setAbsenceCode] = useState('');
  const [showAbsencesSummary, setShowAbsencesSummary] = useState(false);
  const [summaryMonth, setSummaryMonth] = useState(new Date().toISOString().substring(0, 7)); 
  const [allAbsences, setAllAbsences] = useState([]);
  const [absenceEndDate, setAbsenceEndDate] = useState(''); 
  const [isRange, setIsRange] = useState(false);
  const [absenceTurn, setAbsenceTurn] = useState('Ambos');
  const [absenceNotes, setAbsenceNotes] = useState('');
  const [staffAbsences, setStaffAbsences] = useState([]);
  const [processing, setProcessing] = useState(false);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [showPrintOptions, setShowPrintOptions] = useState(false);
  const [printColumns, setPrintColumns] = useState({
      dni: true,
      cargo1: true,
      cargo2: true,
      alta: false,
      domicilio: false,
      telefono: false,
      titulo: false
  });

  const canAccess = ['admin', 'super-admin', 'Administración', 'Equipo Directivo'].includes(user.role) || user.rol === 'admin';

  const getNormRole = (r) => {
      if (!r) return '';

      const clean = String(r).trim();

      const match = roleOptions.find(
        v =>
          String(v).toLowerCase() ===
          clean.toLowerCase()
      );

      return match || clean;
  };

  useEffect(() => {
    if (!showAbsencesSummary) return;
    const qAllAbsences = query(collection(db, 'artifacts', appId, 'public', 'data', 'absences'));
    const unsub = onSnapshot(qAllAbsences, (snap) => {
        setAllAbsences(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });
    return () => unsub();
  }, [showAbsencesSummary, db, appId]);

  useEffect(() => {
      if (!viewingStaff) {
          setStaffAbsences([]);
          return;
      }
      const qAbsences = query(
          collection(db, 'artifacts', appId, 'public', 'data', 'absences'),
          where('staffId', '==', viewingStaff.id)
      );
      
      const unsub = onSnapshot(qAbsences, (snap) => {
          const faltas = snap.docs.map(d => ({ id: d.id, ...d.data() }));
          faltas.sort((a, b) => new Date(b.date) - new Date(a.date));
          setStaffAbsences(faltas);
      });
      return () => unsub();
  }, [viewingStaff, db, appId]);

  const CODIGOS_FALTAS = {
    '114a': 'Enfermedad corta',
    '114c': 'Matrimonio',
    '114d': 'Maternidad',
    '114e': 'Nacimiento',
    '114f': 'Familiar enfermo',
    '114j': 'Duelo familiar',
    '114ll': 'Examen / Prácticas / Días de estudio',
    '114o': 'Causas particulares',
    '114cro': 'Enfermedad Crónica'
  };

  useEffect(() => {
    if (!db || !appId) return;

    const qStaff = query(
      collection(db, 'artifacts', appId, 'public', 'data', 'staff_records'),
      orderBy('lastName', 'asc')
    );
    const unsubStaff = onSnapshot(qStaff, (snap) => {
      setStaffList(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });

    const qStudents = query(
      collection(db, 'artifacts', appId, 'public', 'data', 'students'),
      where('isActive', '==', true)
    );
    const unsubStudents = onSnapshot(qStudents, (snap) => {
      setStudents(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });

    const qUsers = query(
      collection(db, 'artifacts', appId, 'public', 'data', 'users'),
      orderBy('fullName', 'asc')
    );
    const unsubUsers = onSnapshot(qUsers, (snap) => {
      setUsers(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });

    return () => {
      unsubStaff();
      unsubStudents();
      unsubUsers();
    };
  }, [db, appId]);

  const getLinkedUserId = (staff) => {
    if (!staff) return '';
    if (staff.userId) return staff.userId;
    const legacyUser = users.find(item => item.legajoId === staff.id);
    return legacyUser?.id || '';
  };

  const getLinkedUser = (staff) => {
    const userId = getLinkedUserId(staff);
    return users.find(item => item.id === userId) || null;
  };

  const linkedUserIds = new Set(
    staffList
      .map(staff => getLinkedUserId(staff))
      .filter(Boolean)
  );

  const getAvailableUsersForStaff = (staff) => {
    const currentUserId = getLinkedUserId(staff);
    return users
      .filter(item => {
        if (item.id === currentUserId) return true;
        const legacyLinked = item.legajoId;
        if (legacyLinked && legacyLinked !== staff?.id) return false;
        const staffLinked = staffList.find(other => other.userId === item.id);
        if (staffLinked && staffLinked.id !== staff?.id) return false;
        return true;
      })
      .sort((a, b) => `${a.lastName || ''} ${a.firstName || ''}`.localeCompare(`${b.lastName || ''} ${b.firstName || ''}`, 'es'));
  };

  const filteredStaff = staffList.filter(s => {
      const txt = staffFilterText.toLowerCase();
      const matchesText = !txt || `${s.lastName || ''} ${s.firstName || ''} ${s.dni || ''}`.toLowerCase().includes(txt);
      if (!matchesText) return false;

      // Sede / Inclusión, subvención y turnos son datos propios de la escuela.
      if (isSchool) {
          if (filters.modality !== 'all' && (s.modality || 'Sede') !== filters.modality) return false;

          const c1Sub = s.cargo1_subsidized;
          const c2Sub = s.cargo2_subsidized;

          const isMecanizada = (c1Sub === 'true' || c2Sub === 'true');
          const isFueraDePlanta = (
              c1Sub === 'fuera' ||
              c2Sub === 'fuera' ||
              s.cargo1_en_papeles === 'true' ||
              s.cargo2_en_papeles === 'true'
          );
          const isDeno = !isMecanizada && !isFueraDePlanta;

          if (filters.subsidized !== 'all') {
              if (filters.subsidized === 'yes' && !isMecanizada) return false;
              if (filters.subsidized === 'fuera' && !isFueraDePlanta) return false;
              if (filters.subsidized === 'no' && !isDeno) return false;
          }

          const c1Role = getNormRole(s.cargo1_role || s.role);
          const c2Role = getNormRole(s.cargo2_role);
          const c1Turn = (s.cargo1_turn || '').trim().toLowerCase();
          const c2Turn = (s.cargo2_turn || '').trim().toLowerCase();
          const filterRoles = filters.roles || [];
          const filterTurn = filters.turn.toLowerCase();
          const hasC1 = Boolean((s.cargo1_name && s.cargo1_name.trim()) || c1Role || c1Turn);
          const hasC2 = Boolean((s.cargo2_name && s.cargo2_name.trim()) || c2Role || c2Turn);
          const c1MatchesRole = filterRoles.length === 0 || filterRoles.includes(c1Role);
          const c2MatchesRole = filterRoles.length === 0 || filterRoles.includes(c2Role);
          const c1MatchesTurn = filterTurn === 'all' || c1Turn.includes(filterTurn);
          const c2MatchesTurn = filterTurn === 'all' || c2Turn.includes(filterTurn);

          if (filterRoles.length === 0 && filterTurn === 'all') return true;
          return (hasC1 && c1MatchesRole && c1MatchesTurn) || (hasC2 && c2MatchesRole && c2MatchesTurn);
      }

      // Centro de día / consultorio: el filtro útil es el rol.
      const staffRole = getNormRole(s.role || s.cargo1_role);
      const filterRoles = filters.roles || [];

      if (filterRoles.length === 0) return true;
      if (filterRoles.includes('sin-asignar') && !staffRole) return true;

      return filterRoles.includes(staffRole);
  });

  const handlePhotoChange = (e) => {
      const f = e.target.files[0]; if(!f) return;
      setUploading(true);
      const reader = new FileReader();
      reader.onload=(ev)=>{
          const img=new Image();
          img.onload=()=>{
              const c=document.createElement('canvas');
              const s=300/img.width; c.width=300; c.height=img.height*s;
              const ctx=c.getContext('2d'); ctx.drawImage(img,0,0,c.width,c.height);
              setPhotoPreview(c.toDataURL('image/jpeg',0.7));
              setUploading(false);
          };
          img.src=ev.target.result;
      };
      reader.readAsDataURL(f);
  };

  const calcularAntiguedad = (aniosBase, mesesBase, fechaReferencia) => {
      const aBase = parseInt(aniosBase) || 0;
      const mBase = parseInt(mesesBase) || 0;
      if (!fechaReferencia && aBase === 0 && mBase === 0) return '-';

      const refDate = fechaReferencia ? new Date(fechaReferencia + 'T00:00:00') : new Date();
      const hoy = new Date();
      
      let diffAnios = hoy.getFullYear() - refDate.getFullYear();
      let diffMeses = hoy.getMonth() - refDate.getMonth();
      
      if (diffMeses < 0 || (diffMeses === 0 && hoy.getDate() < refDate.getDate())) {
          diffAnios--;
          diffMeses += 12;
      }

      let totalMeses = mBase + diffMeses;
      let totalAnios = aBase + diffAnios;

      if (totalMeses >= 12) {
          totalAnios += Math.floor(totalMeses / 12);
          totalMeses = totalMeses % 12;
      }

      if (totalAnios <= 0 && totalMeses <= 0) return 'Reciente';
      if (totalAnios <= 0) return `${totalMeses} meses`;
      if (totalMeses === 0) return `${totalAnios} años`;
      return `${totalAnios} años, ${totalMeses} mes${totalMeses !== 1 ? 'es' : ''}`;
  };

  const getSafeDate = (d) => {
      if (!d) return '-';
      try {
          return new Date(d.includes('T') ? d : d+'T00:00:00').toLocaleDateString('es-AR');
      } catch(e) {
          return d;
      }
  };

  const getStaffStartDate = (staff) =>
      staff?.fechaInicioActividades ||
      staff?.fechaIngreso ||
      staff?.antiguedadFechaRef ||
      '';

  const getStaffWorkDays = (staff) => {
      if (!staff) return [];
      if (Array.isArray(staff.workDays)) return staff.workDays;
      if (Array.isArray(staff.diasTrabajo)) return staff.diasTrabajo;
      if (typeof staff.workDays === 'string') {
          return staff.workDays.split(',').map(v => v.trim()).filter(Boolean);
      }
      if (typeof staff.diasTrabajo === 'string') {
          return staff.diasTrabajo.split(',').map(v => v.trim()).filter(Boolean);
      }
      return [];
  };

  const getStaffSeniority = (staff) =>
      calcularAntiguedad(
          staff?.antiguedadAnios,
          staff?.antiguedadMeses,
          getStaffStartDate(staff)
      );

  const imprimirFichasDocentes = (lista) => {
      if (!lista || lista.length === 0) return alert("No hay personal para imprimir.");

      if (isNonSchool) {
          let html = `<html><head><title>Fichas de Personal</title>
          <style>
              @import url('https://fonts.googleapis.com/css2?family=Roboto:wght@400;700;900&display=swap');
              body{font-family:'Roboto',sans-serif;padding:20px;color:#222;}
              .page{border:1px solid #eee;padding:30px;margin:0 auto 20px auto;border-radius:8px;page-break-after:always;max-width:800px;border-top:10px solid #8b5cf6;}
              .header{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #ddd;padding-bottom:20px;margin-bottom:20px;}
              .header-text h1{color:#5b21b6;font-size:24px;margin:0;text-transform:uppercase;}
              .header-text p{color:#666;font-size:14px;margin:5px 0 0 0;}
              .photo-box{width:80px;height:80px;background:#eee;border-radius:50%;overflow:hidden;border:3px solid #8b5cf6;display:flex;align-items:center;justify-content:center;font-size:30px;color:#aaa;}
              .photo-box img{width:100%;height:100%;object-fit:cover;}
              .section-title{background:#f3f4f6;color:#5b21b6;padding:8px 15px;font-weight:900;text-transform:uppercase;font-size:12px;border-radius:6px;margin-bottom:10px;border-left:5px solid #8b5cf6;margin-top:20px;}
              .grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:15px;}
              .field{margin-bottom:8px;}
              .label{display:block;font-size:9px;color:#888;text-transform:uppercase;font-weight:bold;}
              .value{font-size:12px;font-weight:bold;color:#333;}
              .days{display:flex;flex-wrap:wrap;gap:5px;}
              .day{background:#ede9fe;color:#5b21b6;border-radius:6px;padding:4px 7px;font-size:10px;font-weight:bold;}
              .footer{text-align:center;font-size:9px;color:#aaa;margin-top:30px;border-top:1px solid #eee;padding-top:10px;}
          </style></head><body>`;

          lista.forEach(s => {
              const linked = getLinkedUser(s);
              const days = getStaffWorkDays(s);
              const startDate = getStaffStartDate(s);
              const seniority = getStaffSeniority(s);
              const role = getNormRole(s.role || s.cargo1_role) || 'Rol pendiente';

              html += `<div class="page">
                  <div class="header">
                      <div class="header-text">
                          <h1>${s.lastName || ''}, ${s.firstName || ''}</h1>
                          <p>DNI: ${s.dni || '-'}</p>
                      </div>
                      <div class="photo-box">${s.photoUrl ? `<img src="${s.photoUrl}"/>` : s.firstName?.[0] || 'U'}</div>
                  </div>

                  <div class="section-title">Datos personales</div>
                  <div class="grid">
                      <div class="field"><span class="label">Fecha Nacimiento</span><span class="value">${s.birthDate ? new Date(s.birthDate + 'T00:00:00').toLocaleDateString('es-AR') : '-'}</span></div>
                      <div class="field"><span class="label">Teléfono / Celular</span><span class="value">${s.phone || '-'}</span></div>
                      <div class="field"><span class="label">Email</span><span class="value">${s.email || '-'}</span></div>
                      <div class="field"><span class="label">Contacto de Emergencia</span><span class="value">${s.emergencyContact || '-'}</span></div>
                      <div class="field" style="grid-column:span 2;"><span class="label">Dirección</span><span class="value">${s.address || '-'}</span></div>
                      <div class="field"><span class="label">Título</span><span class="value">${s.degree || '-'}</span></div>
                      <div class="field"><span class="label">Estado de Estudios</span><span class="value">${s.studyStatus || '-'}</span></div>
                  </div>

                  <div class="section-title">Información laboral</div>
                  <div class="grid">
                      <div class="field"><span class="label">Rol / Función</span><span class="value">${role}</span></div>
                      <div class="field"><span class="label">Horas semanales</span><span class="value">${s.weeklyHours || s.horasSemanales || '-'}</span></div>
                      <div class="field"><span class="label">Inicio de actividades</span><span class="value">${getSafeDate(startDate)}</span></div>
                      <div class="field"><span class="label">Antigüedad en el instituto</span><span class="value">${seniority}</span></div>
                      <div class="field" style="grid-column:span 2;"><span class="label">Días de asistencia / trabajo</span><span class="value">${days.length ? days.join(', ') : '-'}</span></div>
                  </div>

                  <div class="section-title">Cuenta de CENTRA</div>
                  <div class="grid">
                      <div class="field"><span class="label">Usuario</span><span class="value">${linked ? (linked.fullName || `${linked.firstName || ''} ${linked.lastName || ''}`.trim() || linked.username || '-') : 'Sin usuario vinculado'}</span></div>
                      <div class="field"><span class="label">Identificador</span><span class="value">${linked?.username || linked?.email || '-'}</span></div>
                  </div>

                  <div class="footer">${getInstitutionName(institutionConfig)} - Ficha de Personal generada el ${new Date().toLocaleDateString('es-AR')} a las ${new Date().toLocaleTimeString('es-AR', {hour: '2-digit', minute:'2-digit'})}</div>
              </div>`;
          });

          html += '</body></html>';

          const iframe = document.createElement('iframe');
          iframe.style.position = 'fixed'; iframe.style.bottom = '0'; iframe.style.width = '0'; iframe.style.height = '0'; iframe.style.border = '0';
          document.body.appendChild(iframe);
          const printDoc = iframe.contentWindow.document;
          printDoc.open(); printDoc.write(html); printDoc.close();
          setTimeout(() => {
              iframe.contentWindow.focus();
              iframe.contentWindow.print();
              setTimeout(() => document.body.removeChild(iframe), 5000);
          }, 500);

          return;
      }
      let html = `<html><head><title>Fichas Docentes</title>
      <style>
          @import url('https://fonts.googleapis.com/css2?family=Roboto:wght@400;700;900&display=swap');
          body{font-family:'Roboto',sans-serif;padding:20px; color: #222;}
          .page{border:1px solid #eee;padding:30px;margin-bottom:20px;border-radius:8px;page-break-after:always;max-width:800px;margin:0 auto 20px auto;border-top:10px solid #8b5cf6;}
          .header{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #ddd;padding-bottom:20px;margin-bottom:20px;}
          .header-text h1{color:#5b21b6;font-size:24px;margin:0;text-transform:uppercase;}
          .header-text p{color:#666;font-size:14px;margin:5px 0 0 0;}
          .photo-box{width:80px;height:80px;background:#eee;border-radius:50%;overflow:hidden;border:3px solid #8b5cf6;display:flex;align-items:center;justify-content:center;font-size:30px;color:#aaa;}
          .photo-box img{width:100%;height:100%;object-fit:cover;}
          .section-title{background:#f3f4f6;color:#5b21b6;padding:8px 15px;font-weight:900;text-transform:uppercase;font-size:12px;border-radius:6px;margin-bottom:10px;border-left:5px solid #8b5cf6; margin-top:20px;}
          .grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:15px;}
          .field{margin-bottom:5px;}
          .label{display:block;font-size:9px;color:#888;text-transform:uppercase;font-weight:bold;}
          .value{font-size:12px;font-weight:bold;color:#333;}
          .footer{text-align:center;font-size:9px;color:#aaa;margin-top:30px;border-top:1px solid #eee;padding-top:10px;}
          .cargo-card { border: 2px solid #e5e7eb; border-radius: 8px; padding: 15px; margin-bottom: 15px; background-color: #f9fafb; }
          .cargo-card.active { border-color: #c4b5fd; background-color: #fff; }
          .cargo-header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px dashed #e5e7eb; padding-bottom: 10px; margin-bottom: 15px; }
          .cargo-role { font-size: 16px; font-weight: 900; color: #6d28d9; text-transform: uppercase; }
          .badge-sub { background: #d1fae5; color: #065f46; padding: 4px 8px; border-radius: 4px; font-size: 10px; font-weight: bold; }
          .badge-nosub { background: #f3f4f6; color: #4b5563; padding: 4px 8px; border-radius: 4px; font-size: 10px; font-weight: bold; }
          .badge-papeles { background: #fee2e2; color: #991b1b; padding: 4px 8px; border-radius: 4px; font-size: 10px; font-weight: bold; margin-left: 5px; }
          .cargo-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px; }
      </style></head><body>`;
      
      lista.forEach(s => {
          let antiguedad = getStaffSeniority(s);
          
          let c1Role = getNormRole(s.cargo1_role || s.role) || 'Rol Pendiente';
          let c2Role = getNormRole(s.cargo2_role) || 'Rol Pendiente';

          const hasC1 = Boolean((s.cargo1_name && s.cargo1_name.trim()) || c1Role !== 'Rol Pendiente' || (s.cargo1_turn && s.cargo1_turn.trim()));
          const hasC2 = Boolean((s.cargo2_name && s.cargo2_name.trim()) || c2Role !== 'Rol Pendiente' || (s.cargo2_turn && s.cargo2_turn.trim()));

          let c1Html = '';
          if (hasC1) {
              let subBadge = (s.cargo1_subsidized === 'true' || s.isSubsidized === 'true') ? '<span class="badge-sub">SUBVENCIONADO (MECA)</span>' : '<span class="badge-nosub">SIN SUBVENCIÓN (DENO)</span>';
              let papelesBadge = s.cargo1_en_papeles === 'true' ? '<span class="badge-papeles">SOLO EN PAPELES</span>' : '';
              let bajaC1 = s.cargo1_baja ? `<span style="color:red; font-size:10px; margin-left:10px;">BAJA: ${getSafeDate(s.cargo1_baja)}</span>` : '';
              c1Html = `
              <div class="cargo-card active">
                  <div class="cargo-header">
                      <span class="cargo-role">CARGO 1: ${c1Role} ${bajaC1}</span>
                      <div>${subBadge}${papelesBadge}</div>
                  </div>
                  <div class="cargo-grid">
                      <div class="field"><span class="label">N° de Cargo</span><span class="value">${s.cargo1_numero || '-'}</span></div>
                      <div class="field"><span class="label">Detalle / Nombre</span><span class="value">${s.cargo1_name || '-'}</span></div>
                      <div class="field"><span class="label">Turno</span><span class="value">${s.cargo1_turn || '-'}</span></div>
                      <div class="field"><span class="label">Tipo</span><span class="value" style="text-transform:uppercase;">${s.cargo1_type || '-'}</span></div>
                      <div class="field"><span class="label">Fecha Alta</span><span class="value">${getSafeDate(s.cargo1_ingreso)}</span></div>
                  </div>
              </div>`;
          } else {
              c1Html = `<div class="cargo-card"><div class="cargo-role" style="color:#aaa; font-size: 14px;">CARGO 1: NO TRABAJA / SIN CARGO</div></div>`;
          }

          let c2Html = '';
          if (hasC2) {
              let subBadge = s.cargo2_subsidized === 'true' ? '<span class="badge-sub">SUBVENCIONADO (MECA)</span>' : '<span class="badge-nosub">SIN SUBVENCIÓN (DENO)</span>';
              let papelesBadge = s.cargo2_en_papeles === 'true' ? '<span class="badge-papeles">SOLO EN PAPELES</span>' : '';
              let bajaC2 = s.cargo2_baja ? `<span style="color:red; font-size:10px; margin-left:10px;">BAJA: ${getSafeDate(s.cargo2_baja)}</span>` : '';
              c2Html = `
              <div class="cargo-card active">
                  <div class="cargo-header">
                      <span class="cargo-role">CARGO 2: ${c2Role} ${bajaC2}</span>
                      <div>${subBadge}${papelesBadge}</div>
                  </div>
                  <div class="cargo-grid">
                      <div class="field"><span class="label">N° de Cargo</span><span class="value">${s.cargo2_numero || '-'}</span></div>
                      <div class="field"><span class="label">Detalle / Nombre</span><span class="value">${s.cargo2_name || '-'}</span></div>
                      <div class="field"><span class="label">Turno</span><span class="value">${s.cargo2_turn || '-'}</span></div>
                      <div class="field"><span class="label">Tipo</span><span class="value" style="text-transform:uppercase;">${s.cargo2_type || '-'}</span></div>
                      <div class="field"><span class="label">Fecha Alta</span><span class="value">${getSafeDate(s.cargo2_ingreso)}</span></div>
                  </div>
              </div>`;
          } else {
              c2Html = `<div class="cargo-card"><div class="cargo-role" style="color:#aaa; font-size: 14px;">CARGO 2: NO TRABAJA / SIN CARGO</div></div>`;
          }

          html += `<div class="page">
              <div class="header">
                  <div class="header-text"><h1>${s.lastName}, ${s.firstName}</h1><p>DNI: ${s.dni || '-'} | Modalidad: <strong style="color: #6b28d9;">${s.modality || 'Sede'}</strong></p></div>
                  <div class="photo-box">${s.photoUrl ? `<img src="${s.photoUrl}"/>` : s.firstName?.[0] || 'U'}</div>
              </div>
              <div class="section-title">Datos Personales y Formación</div>
              <div class="grid">
                  <div class="field"><span class="label">Fecha Nacimiento</span><span class="value">${s.birthDate ? new Date(s.birthDate + 'T00:00:00').toLocaleDateString('es-AR') : '-'}</span></div>
                  <div class="field"><span class="label">Teléfono / Celular</span><span class="value">${s.phone || '-'}</span></div>
                  <div class="field"><span class="label">Email</span><span class="value">${s.email || '-'}</span></div>
                  <div class="field"><span class="label">Contacto de Emergencia</span><span class="value" style="color:#dc2626">${s.emergencyContact || '-'}</span></div>
                  <div class="field" style="grid-column: span 2;"><span class="label">Dirección</span><span class="value">${s.address || '-'}</span></div>
                  <div class="field"><span class="label">Título</span><span class="value">${s.degree || '-'}</span></div>
                  <div class="field"><span class="label">Estado de Estudios</span><span class="value">${s.studyStatus || '-'}</span></div>
              </div>
              <div class="section-title">Antigüedad e Ingreso Institucional</div>
              <div class="grid">
                  <div class="field"><span class="label">Fecha Ingreso Inst.</span><span class="value">${s.fechaIngreso ? new Date(s.fechaIngreso + 'T00:00:00').toLocaleDateString('es-AR') : '-'}</span></div>
                  <div class="field"><span class="label">Antigüedad Reconocida Total</span><span class="value" style="color:#5b21b6; font-size:14px;">${antiguedad}</span></div>
              </div>
              <div class="section-title" style="margin-bottom: 15px;">Detalle de Cargos</div>
              ${c1Html}
              ${c2Html}
              <div class="footer">${getInstitutionName(institutionConfig)} - Legajo Docente generado el ${new Date().toLocaleDateString('es-AR')} a las ${new Date().toLocaleTimeString('es-AR', {hour: '2-digit', minute:'2-digit'})}</div>
          </div>`;
      });
      html += '</body></html>';

      const iframe = document.createElement('iframe'); 
      iframe.style.position = 'fixed'; iframe.style.bottom = '0'; iframe.style.width = '0'; iframe.style.height = '0'; iframe.style.border = '0'; 
      document.body.appendChild(iframe); 
      const doc = iframe.contentWindow.document; doc.open(); doc.write(html); doc.close(); 
      setTimeout(() => { iframe.contentWindow.focus(); iframe.contentWindow.print(); setTimeout(() => { document.body.removeChild(iframe); }, 5000); }, 500);
  };

  const imprimirPlanillaGeneral = (lista) => {
      if (!lista || lista.length === 0) return alert("No hay personal para imprimir.");

      if (isNonSchool) {
          const LOGO_APP = institutionConfig?.logoUrl || '/icon-192.png';

          let html = `<html><head><title>Planilla de Personal</title>
          <style>
              @import url('https://fonts.googleapis.com/css2?family=Roboto:wght@400;700;900&display=swap');
              @page { size: landscape; margin: 10mm; }
              body { font-family: 'Roboto', sans-serif; padding: 0; color: #1e293b; font-size: 9px; }
              .header-table { width:100%; border-bottom:2px solid #6d28d9; margin-bottom:15px; }
              table.data-table { width:100%; border-collapse:collapse; }
              .data-table th { background:#f8fafc; padding:8px; border:1px solid #e2e8f0; text-transform:uppercase; font-weight:900; text-align:left; }
              .data-table td { padding:8px; border:1px solid #e2e8f0; vertical-align:top; }
              tr:nth-child(even) { background-color:#f1f5f9; }
          </style></head><body>
          <table class="header-table"><tr>
              <td><img src="${LOGO_APP}" style="height:40px;"></td>
              <td style="text-align:center;"><h1 style="margin:0;font-size:18px;color:#6d28d9;">Planilla de Personal Institucional</h1></td>
              <td style="text-align:right;font-weight:bold;">${institutionConfig.schoolYear || ''}</td>
          </tr></table>
          <table class="data-table">
              <thead><tr>
                  <th>Apellido y Nombre</th>
                  <th>DNI</th>
                  <th>Rol / Función</th>
                  <th>Días de trabajo</th>
                  <th>Horas semanales</th>
                  <th>Inicio de actividades</th>
                  <th>Antigüedad</th>
              </tr></thead><tbody>`;

          lista.forEach(s => {
              const days = getStaffWorkDays(s);
              html += `<tr>
                  <td style="font-weight:700;text-transform:uppercase;">${s.lastName || ''}, ${s.firstName || ''}</td>
                  <td>${s.dni || '-'}</td>
                  <td style="font-weight:700;">${getNormRole(s.role || s.cargo1_role) || '-'}</td>
                  <td>${days.length ? days.join(', ') : '-'}</td>
                  <td>${s.weeklyHours || s.horasSemanales || '-'}</td>
                  <td>${getSafeDate(getStaffStartDate(s))}</td>
                  <td>${getStaffSeniority(s)}</td>
              </tr>`;
          });

          html += `</tbody></table>
          <p style="text-align:right;font-size:8px;margin-top:10px;">Generado el ${new Date().toLocaleString('es-AR')}</p>
          </body></html>`;

          const iframe = document.createElement('iframe');
          iframe.style.display = 'none';
          document.body.appendChild(iframe);
          const printDoc = iframe.contentWindow.document;
          printDoc.open(); printDoc.write(html); printDoc.close();
          setTimeout(() => {
              iframe.contentWindow.focus();
              iframe.contentWindow.print();
              document.body.removeChild(iframe);
          }, 500);

          return;
      }
      
      const LOGO_APP = institutionConfig?.logoUrl || '/icon-192.png';

      let html = `<html><head><title>Planilla Personalizada</title>
      <style>
          @import url('https://fonts.googleapis.com/css2?family=Roboto:wght@400;700;900&display=swap');
          @page { size: landscape; margin: 10mm; }
          body { font-family: 'Roboto', sans-serif; padding: 0; color: #1e293b; font-size: 9px; }
          .header-table { width: 100%; border-bottom: 2px solid #6d28d9; margin-bottom: 15px; }
          table.data-table { width: 100%; border-collapse: collapse; }
          .data-table th { background: #f8fafc; padding: 8px; border: 1px solid #e2e8f0; text-transform: uppercase; font-weight: 900; text-align: left; }
          .data-table td { padding: 8px; border: 1px solid #e2e8f0; vertical-align: middle; }
          tr:nth-child(even) { background-color: #f1f5f9; }
          .cargo-role { font-weight: 900; color: #4338ca; font-size: 8px; text-transform: uppercase; }
      </style></head><body>
      <table class="header-table"><tr>
          <td><img src="${LOGO_APP}" style="height:40px;"></td>
          <td style="text-align:center;"><h1 style="margin:0; font-size:18px; color:#6d28d9;">Planilla de Personal Institucional</h1></td>
          <td style="text-align:right; font-weight:bold;">Ciclo ${institutionConfig.schoolYear || new Date().getFullYear()}</td>
      </tr></table>
      <table class="data-table">
          <thead><tr>
              <th>Apellido y Nombre</th>
              ${printColumns.dni ? '<th>DNI</th>' : ''}
              ${printColumns.cargo1 ? '<th>Cargo 1</th>' : ''}
              ${printColumns.cargo2 ? '<th>Cargo 2</th>' : ''}
              ${printColumns.alta ? '<th>Ingreso Inst.</th>' : ''}
              ${printColumns.domicilio ? '<th>Dirección</th>' : ''}
              ${printColumns.telefono ? '<th>Teléfono</th>' : ''}
              ${printColumns.titulo ? '<th>Título</th>' : ''}
          </tr></thead><tbody>`;
      
      lista.forEach(s => {
          html += `<tr>
              <td style="font-weight:700; text-transform:uppercase;">${s.lastName}, ${s.firstName}</td>
              ${printColumns.dni ? `<td>${s.dni || '-'}</td>` : ''}
              ${printColumns.cargo1 ? `<td><div class="cargo-role">${s.cargo1_role || s.role || ''}</div>${s.cargo1_name || ''} ${s.cargo1_baja ? '<b style="color:red;">(BAJA)</b>' : ''}</td>` : ''}
              ${printColumns.cargo2 ? `<td><div class="cargo-role">${s.cargo2_role || ''}</div>${s.cargo2_name || ''} ${s.cargo2_baja ? '<b style="color:red;">(BAJA)</b>' : ''}</td>` : ''}
              ${printColumns.alta ? `<td>${s.fechaIngreso ? new Date(s.fechaIngreso+'T12:00:00').toLocaleDateString('es-AR') : '-'}</td>` : ''}
              ${printColumns.domicilio ? `<td>${s.address || '-'}</td>` : ''}
              ${printColumns.telefono ? `<td>${s.phone || '-'}</td>` : ''}
              ${printColumns.titulo ? `<td>${s.degree || '-'}</td>` : ''}
          </tr>`;
      });

      html += `</tbody></table><p style="text-align:right; font-size:8px; margin-top:10px;">Generado el ${new Date().toLocaleString('es-AR')}</p></body></html>`;

      const iframe = document.createElement('iframe');
      iframe.style.display = 'none';
      document.body.appendChild(iframe);
      const doc = iframe.contentWindow.document; doc.open(); doc.write(html); doc.close();
      setTimeout(() => { iframe.contentWindow.focus(); iframe.contentWindow.print(); document.body.removeChild(iframe); }, 500);
  };

  const downloadStaffTemplate = () => {
    const headers = [
      'APELLIDO','NOMBRE','DNI','FECHA_NACIMIENTO','DOMICILIO','TELEFONO',
      'CONTACTO_EMERGENCIA','CORREO','ESTADO_ESTUDIOS','TITULO','ROL_FUNCION',
      'MODALIDAD','CARGO1_SUBVENCIONADO','CARGO1_NOMBRE','CARGO1_TIPO',
      'CARGO1_TURNO','CARGO1_REVISTA','CARGO2_NOMBRE','CARGO2_TIPO',
      'CARGO2_TURNO','CARGO2_REVISTA','DIAS_TRABAJO','HORAS_SEMANALES',
      'FECHA_INICIO','CREAR_USUARIO'
    ];
    const example = [
      'PEREZ','MARIA','30111222','15/04/1985','Calle 123','1122334455',
      'Ana 1144556677','maria@institucion.org','Completo','Lic. en Psicopedagogía',
      roleOptions[0] || 'Docente','Sede','SI','Cargo / función','Titular',
      'Mañana','Activa','','','','','Lunes|Martes|Miércoles','20','01/03/2024','NO'
    ];

    const personalSheet = XLSX.utils.aoa_to_sheet([headers, example]);
    personalSheet['!cols'] = [
      { wch: 20 }, { wch: 20 }, { wch: 14 }, { wch: 18 }, { wch: 28 },
      { wch: 18 }, { wch: 25 }, { wch: 30 }, { wch: 20 }, { wch: 30 },
      { wch: 24 }, { wch: 16 }, { wch: 22 }, { wch: 25 }, { wch: 18 },
      { wch: 16 }, { wch: 16 }, { wch: 25 }, { wch: 18 }, { wch: 16 },
      { wch: 16 }, { wch: 30 }, { wch: 18 }, { wch: 18 }, { wch: 18 }
    ];
    personalSheet['!autofilter'] = { ref: `A1:${XLSX.utils.encode_col(headers.length - 1)}2` };
    personalSheet['!freeze'] = { xSplit: 0, ySplit: 1, topLeftCell: 'A2', activePane: 'bottomLeft', state: 'frozen' };

    const instructions = [
      ['CENTRA · CARGA MASIVA DE PERSONAL'],
      ['Cómo completar la planilla'],
      ['1. En la hoja “Personal”, completá una fila por cada persona. La primera fila contiene los nombres de las columnas: no la borres ni la modifiques.'],
      ['2. Las columnas APELLIDO, NOMBRE y DNI son obligatorias. El DNI permite detectar registros duplicados.'],
      ['3. Las fechas se completan en formato DD/MM/AAAA. Por ejemplo: 15/04/1985.'],
      ['4. En DIAS_TRABAJO, escribí los días separados por |. Ejemplo: Lunes|Martes|Miércoles.'],
      ['5. En CREAR_USUARIO escribí SI para crear también una cuenta de acceso a CENTRA o NO para cargar solamente el legajo.'],
      ['6. Si elegís SI, completá CORREO con una dirección válida. CENTRA enviará un correo para que la persona establezca su contraseña.'],
      ['7. No escribas contraseñas en esta planilla.'],
      ['8. Podés borrar la fila de ejemplo antes de cargar tus datos. No cambies el orden ni el texto de los encabezados.'],
      ['9. Guardá el archivo en formato Libro de Excel (.xlsx) y subilo desde la ventana de carga masiva de CENTRA.'],
      [''],
      ['Qué hace CENTRA al importar'],
      ['Los registros se incorporan a Personal y se sincronizan con los registros internos correspondientes. Si solicitás crear una cuenta, también se vincula con el legajo.'],
      ['Los DNI que ya existan o estén repetidos dentro del archivo se omiten para evitar duplicados.']
    ];
    const instructionsSheet = XLSX.utils.aoa_to_sheet(instructions);
    instructionsSheet['!cols'] = [{ wch: 115 }];
    instructionsSheet['!rows'] = instructions.map((_, index) => ({ hpt: index === 0 ? 28 : 34 }));

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, personalSheet, 'Personal');
    XLSX.utils.book_append_sheet(workbook, instructionsSheet, 'Instrucciones');
    XLSX.writeFile(workbook, 'plantilla_carga_masiva_personal_CENTRA.xlsx');
  };

  const handleImportStaff = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProcessing(true);
    let secondaryAuth = null;
    const createdAuthUsers = [];
    try {
      if (!/\.xlsx?$/i.test(file.name)) {
        throw new Error('Seleccioná un archivo de Excel (.xlsx o .xls).');
      }
      const fileBuffer = await file.arrayBuffer();
      const workbook = XLSX.read(fileBuffer, { type: 'array', cellDates: true });
      const firstSheetName = workbook.SheetNames.find(name => name.toLowerCase() === 'personal') || workbook.SheetNames[0];
      if (!firstSheetName) throw new Error('El archivo de Excel no contiene hojas para importar.');
      const worksheet = workbook.Sheets[firstSheetName];
      const sheetRows = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '', raw: true, blankrows: false });
      if (sheetRows.length < 2) throw new Error('La hoja no contiene filas para importar.');
      const headers = sheetRows[0].map(h => normalizeStaffName(h).replace(/[^a-z0-9]/g, '_'));
      const records = sheetRows.slice(1).map(cols =>
        Object.fromEntries(headers.map((header, i) => [header, cols[i] ?? '']))
      ).filter(row => Object.values(row).some(value => String(value).trim()));
      const get = (row, key) => String(row[key] || '').trim();
      const existingDnis = new Set(staffList.map(item => normalizeStaffDni(item.dni)).filter(Boolean));
      const incomingDnis = new Set();
      const validRows = [];
      const issues = [];
      records.forEach((row, index) => {
        const dni = normalizeStaffDni(get(row, 'dni'));
        const firstName = get(row, 'nombre');
        const lastName = get(row, 'apellido');
        if (!firstName || !lastName || !dni) {
          issues.push(`Fila ${index + 2}: falta nombre, apellido o DNI.`); return;
        }
        if (existingDnis.has(dni) || incomingDnis.has(dni)) {
          issues.push(`Fila ${index + 2}: DNI ${dni} duplicado; no se importará.`); return;
        }
        incomingDnis.add(dni);
        validRows.push(row);
      });
      if (!validRows.length) throw new Error(`No hay filas válidas para importar.\n${issues.slice(0, 12).join('\n')}`);
      const createCount = validRows.filter(row => ['SI','SÍ','YES','1'].includes(get(row, 'crear_usuario').toUpperCase())).length;
      const summary = `Se encontraron ${records.length} filas.\n\nSe importarán: ${validRows.length}\nSe omitirán por datos incompletos o DNI duplicado: ${records.length - validRows.length}\nSe crearán cuentas de usuario: ${createCount}\n\n¿Continuar?`;
      if (!window.confirm(summary)) return;

      const basePath = ['artifacts', appId, 'public', 'data'];
      const usersByEmail = new Set(users.map(item => String(item.email || '').toLowerCase()).filter(Boolean));
      const usersByUsername = new Set(users.map(item => String(item.username || '').toLowerCase()).filter(Boolean));
      const staffByDni = new Set(staffList.map(item => normalizeStaffDni(item.dni)).filter(Boolean));
      let imported = 0, accountsCreated = 0, accountErrors = 0;

      for (const row of validRows) {
        const firstName = get(row, 'nombre');
        const lastName = get(row, 'apellido');
        const email = get(row, 'correo').toLowerCase();
        const dni = normalizeStaffDni(get(row, 'dni'));
        const role = get(row, 'rol_funcion');
        const birthRaw = get(row, 'fecha_nacimiento');
        const startRaw = get(row, 'fecha_inicio');
        const toIsoDate = value => {
          if (!value) return '';
          if (value instanceof Date && !Number.isNaN(value.getTime())) {
            const year = value.getFullYear();
            const month = String(value.getMonth() + 1).padStart(2, '0');
            const day = String(value.getDate()).padStart(2, '0');
            return `${year}-${month}-${day}`;
          }
          if (typeof value === 'number' && Number.isFinite(value)) {
            const parsed = XLSX.SSF.parse_date_code(value);
            if (parsed) return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
          }
          const text = String(value).trim();
          if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
          const parts = text.split(/[\/.-]/);
          return parts.length === 3 ? `${parts[2]}-${parts[1].padStart(2,'0')}-${parts[0].padStart(2,'0')}` : text;
        };
        const workDays = get(row, 'dias_trabajo').split(/[|,]/).map(v => v.trim()).filter(Boolean);
        const staffData = {
          lastName, firstName, dni,
          birthDate: toIsoDate(birthRaw), address: get(row, 'domicilio'),
          phone: get(row, 'telefono'), emergencyContact: get(row, 'contacto_emergencia'),
          email, studyStatus: get(row, 'estado_estudios'), degree: get(row, 'titulo'),
          role, cargo1_role: role, modality: get(row, 'modalidad') || (isSchool ? 'Sede' : ''),
          cargo1_subsidized: get(row, 'cargo1_subvencionado').toUpperCase() === 'SI' ? 'true' : 'false',
          cargo1_en_papeles: 'false', cargo1_name: get(row, 'cargo1_nombre'),
          cargo1_type: get(row, 'cargo1_tipo'), cargo1_turn: get(row, 'cargo1_turno'),
          cargo1_revista: get(row, 'cargo1_revista'), cargo2_name: get(row, 'cargo2_nombre'),
          cargo2_type: get(row, 'cargo2_tipo'), cargo2_turn: get(row, 'cargo2_turno'),
          cargo2_revista: get(row, 'cargo2_revista'), cargo2_en_papeles: 'false',
          workDays, weeklyHours: get(row, 'horas_semanales'),
          fechaInicioActividades: toIsoDate(startRaw), fechaIngreso: toIsoDate(startRaw),
          antiguedadFechaRef: toIsoDate(startRaw), createdAt: serverTimestamp(), updatedAt: serverTimestamp()
        };
        let userId = '';
        const wantsUser = ['SI','SÍ','YES','1'].includes(get(row, 'crear_usuario').toUpperCase());
        if (wantsUser) {
          if (!email || usersByEmail.has(email)) {
            accountErrors += 1;
          } else {
            const username = makeStaffUsername(firstName, lastName);
            let finalUsername = username;
            let suffix = 2;
            while (usersByUsername.has(finalUsername)) { finalUsername = `${username}${suffix++}`; }
            let createdUserDocRef = null;
            try {
              if (!secondaryAuth) secondaryAuth = getStaffImportAuth();
              const temporaryPassword = `${crypto.randomUUID()}Aa1!`;
              const credential = await createUserWithEmailAndPassword(secondaryAuth, email, temporaryPassword);
              createdAuthUsers.push(credential.user);
              const userRef = await addDoc(collection(db, ...basePath, 'users'), {
                firstName, lastName, fullName: `${firstName} ${lastName}`.trim(),
                username: finalUsername, email, role: role || roleOptions[0] || 'Personal',
                rol: 'user', uid: credential.user.uid, authProvider: 'password',
                createdAt: serverTimestamp(), active: true
              });
              createdUserDocRef = userRef;
              userId = userRef.id;
              await sendPasswordResetEmail(secondaryAuth, email);
              await signOutAuth(secondaryAuth);
              usersByEmail.add(email); usersByUsername.add(finalUsername);
              accountsCreated += 1;
            } catch (error) {
              accountErrors += 1;
              if (createdUserDocRef) {
                try { await deleteDoc(createdUserDocRef); } catch (cleanupError) { console.error('No se pudo limpiar el perfil de usuario incompleto:', cleanupError); }
              }
              userId = '';
              if (secondaryAuth?.currentUser) {
                try { await deleteUser(secondaryAuth.currentUser); } catch (rollbackError) { console.error('No se pudo revertir cuenta auxiliar:', rollbackError); }
              }
              try { await signOutAuth(secondaryAuth); } catch (_) {}
              console.error('No se pudo crear la cuenta para', email, error);
            }
          }
        }
        const staffRef = await addDoc(collection(db, ...basePath, 'staff_records'), { ...staffData, ...(userId ? { userId } : {}) });
        const fullName = `${firstName} ${lastName}`.trim();
        const inactive = isSchool ? Boolean(staffData.cargo1_baja && (!staffData.cargo2_name || staffData.cargo2_baja)) : false;
        await setDoc(doc(db, ...basePath, COLLECTIONS.PEOPLE, staffRef.id), {
          firstName, lastName, fullName, email, phone: staffData.phone,
          photoUrl: '', type: 'staff', active: !inactive, createdAt: serverTimestamp(), updatedAt: serverTimestamp()
        }, { merge: true });
        await setDoc(doc(db, ...basePath, COLLECTIONS.STAFF_PROFILES, staffRef.id), {
          personId: staffRef.id, ...staffData, ...(userId ? { userId } : {}),
          createdAt: serverTimestamp(), updatedAt: serverTimestamp()
        }, { merge: true });
        if (userId) await updateDoc(doc(db, ...basePath, 'users', userId), { legajoId: staffRef.id });
        imported += 1;
        staffByDni.add(dni);
      }
      const issueText = issues.length ? `\n\nFilas omitidas:\n${issues.slice(0, 15).join('\n')}` : '';
      alert(`Carga masiva finalizada.\n\nPersonal importado: ${imported}\nUsuarios creados: ${accountsCreated}\nCuentas no creadas (revisar correo/duplicados): ${accountErrors}${issueText}`);
    } catch (error) {
      console.error(error);
      alert(`No se pudo completar la importación: ${error.message}`);
    } finally {
      if (secondaryAuth) {
        try { if (secondaryAuth.currentUser) await signOutAuth(secondaryAuth); } catch (_) {}
      }
      setProcessing(false);
    }
  };

  const handleSaveStaff = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const d = Object.fromEntries(fd.entries());

    delete d.id;

    const selectedUserId = String(d.userId || '').trim();
    delete d.userId;

    // Los días son múltiples checkboxes y FormData necesita getAll().
    if (isNonSchool) {
      d.workDays = fd.getAll('workDays');
    }

    const currentUserId = getLinkedUserId(editingStaff);
    const targetUser = selectedUserId
      ? users.find(item => item.id === selectedUserId)
      : null;

    if (isNonSchool) {
      const selectedRole = String(d.role || '').trim();
      const selectedWorkDays = Array.isArray(d.workDays) ? d.workDays : [];
      const weeklyHours = String(d.weeklyHours || '').trim();
      const startDate = String(d.fechaInicioActividades || '').trim();

      if (!selectedRole) {
        alert('Seleccioná el rol o función del personal.');
        return;
      }

      if (selectedWorkDays.length === 0) {
        alert('Seleccioná al menos un día de trabajo/asistencia.');
        return;
      }

      if (!weeklyHours || Number(weeklyHours) <= 0) {
        alert('Ingresá la cantidad de horas semanales.');
        return;
      }

      if (!startDate) {
        alert('Ingresá la fecha de inicio de actividades.');
        return;
      }

      // Guardamos también role en cargo1_role para mantener compatibilidad
      // con las funciones históricas del sistema.
      d.role = selectedRole;
      d.cargo1_role = selectedRole;
      d.workDays = selectedWorkDays;
      d.fechaInicioActividades = startDate;
      d.fechaIngreso = startDate;
      d.antiguedadFechaRef = startDate;
      d.weeklyHours = weeklyHours;
      if (Array.isArray(editingStaff?.scheduleBlocks) && editingStaff.scheduleBlocks.length) {
        d.scheduleBlocks = editingStaff.scheduleBlocks;
        d.weeklyHours = String(scheduleHours(editingStaff.scheduleBlocks).toFixed(2).replace(/\.00$/, '').replace(/0$/, ''));
      }
    }

    // Todo registro de Personal debe quedar asociado a una cuenta CENTRA.
    if (!selectedUserId) {
      alert('Este registro de Personal necesita una cuenta de CENTRA vinculada. Seleccioná un usuario antes de guardar.');
      return;
    }

    if (!targetUser) {
      alert('La cuenta seleccionada ya no existe. Volvé a elegirla.');
      return;
    }

    const alreadyLinkedStaff = staffList.find(staff => {
      if (editingStaff?.id && staff.id === editingStaff.id) return false;
      return getLinkedUserId(staff) === selectedUserId;
    });

    if (alreadyLinkedStaff) {
      alert(`La cuenta de ${targetUser.fullName || targetUser.username} ya está vinculada a otro registro de Personal.`);
      return;
    }

    d.photoUrl = photoPreview || editingStaff?.photoUrl || '';

    if (isSchool && (!d.cargo2_name || d.cargo2_name.trim() === '')) {
      d.cargo2_role = '';
      d.cargo2_turn = '';
      d.cargo2_type = '';
      d.cargo2_revista = '';
      d.cargo2_ingreso = '';
      d.cargo2_name = '';
      d.cargo2_subsidized = 'false';
      d.cargo2_en_papeles = 'false';
      d.cargo2_baja = '';
    }

   try {
      setProcessing(true);

      let staffId = editingStaff?.id || '';
      const firstName = String(d.firstName || editingStaff?.firstName || '').trim();
      const lastName = String(d.lastName || editingStaff?.lastName || '').trim();
      const fullName = `${firstName} ${lastName}`.trim();
      // La baja de un cargo no implica egreso institucional.
      // El estado general depende exclusivamente de la fecha de egreso institucional.
      const isInactive = Boolean(d.fechaEgreso);

      if (editingStaff?.id) {
        staffId = editingStaff.id;
        await updateDoc(
          doc(db, 'artifacts', appId, 'public', 'data', 'staff_records', editingStaff.id),
          { ...d, userId: selectedUserId, active: !isInactive, updatedAt: serverTimestamp() }
        );

        if (currentUserId && currentUserId !== selectedUserId) {
          await updateDoc(
            doc(db, 'artifacts', appId, 'public', 'data', 'users', currentUserId),
            { legajoId: deleteField() }
          );
        }
      } else {
        const staffRef = await addDoc(
          collection(db, 'artifacts', appId, 'public', 'data', 'staff_records'),
          { ...d, userId: selectedUserId, active: !isInactive, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }
        );
        staffId = staffRef.id;
      }

      // Sincronizar con people y staff_profiles para que aparezca en Grupos/Talleres
      await setDoc(
        doc(db, 'artifacts', appId, 'public', 'data', COLLECTIONS.PEOPLE, staffId),
        {
          firstName,
          lastName,
          fullName,
          email: d.email || '',
          phone: d.phone || '',
          photoUrl: d.photoUrl || '',
          type: 'staff',
          active: !isInactive,
          updatedAt: serverTimestamp(),
          ...(editingStaff?.id ? {} : { createdAt: serverTimestamp() })
        },
        { merge: true }
      );

      await setDoc(
        doc(db, 'artifacts', appId, 'public', 'data', COLLECTIONS.STAFF_PROFILES, staffId),
        {
          personId: staffId,
          ...d,
          userId: selectedUserId,
          active: !isInactive,
          updatedAt: serverTimestamp(),
          ...(editingStaff?.id ? {} : { createdAt: serverTimestamp() })
        },
        { merge: true }
      );

      // Mantener siempre la relación bidireccional Usuario <-> Personal.
      await updateDoc(
        doc(db, 'artifacts', appId, 'public', 'data', 'users', selectedUserId),
        { legajoId: staffId }
      );

      const nextStaff = {
        ...(editingStaff || {}),
        ...d,
        id: staffId,
        userId: selectedUserId,
        active: !isInactive
      };

      if (isNonSchool) {
        nextStaff.role = d.role;
        nextStaff.cargo1_role = d.cargo1_role;
        nextStaff.workDays = d.workDays;
        nextStaff.fechaInicioActividades = d.fechaInicioActividades;
        nextStaff.fechaIngreso = d.fechaIngreso;
        nextStaff.antiguedadFechaRef = d.antiguedadFechaRef;
        nextStaff.weeklyHours = d.weeklyHours;
        if (Array.isArray(d.scheduleBlocks)) nextStaff.scheduleBlocks = d.scheduleBlocks;
      }

      if (viewingStaff?.id === staffId) {
        setViewingStaff(nextStaff);
      }

      setShowStaffForm(false);
      setEditingStaff(null);
      setPhotoPreview(null);
      alert('✅ Registro de Personal actualizado y vinculado a su usuario de CENTRA.');
    } catch (err) {
      alert('Error: ' + err.message);
    } finally {
      setProcessing(false);
    }
  };

  const calculateStats = () => {
      const stats = {
          cargos: { simple: 0, doble: 0 },
      };

      if (isNonSchool) {
          return stats;
      }

      filteredStaff.forEach(s => {
          const c1Role = getNormRole(s.cargo1_role || s.role);
          const c2Role = getNormRole(s.cargo2_role);
          const c1Turn = (s.cargo1_turn || '').toLowerCase();
          const c2Turn = (s.cargo2_turn || '').toLowerCase();
          
          const filterRoles = filters.roles || [];
          const filterTurn = filters.turn.toLowerCase();

          const hasC1 = Boolean((s.cargo1_name && s.cargo1_name.trim()) || c1Role || c1Turn);
          const hasC2 = Boolean((s.cargo2_name && s.cargo2_name.trim()) || c2Role || c2Turn);

          const c1IsUnassigned = !hasC1 || !roleOptions.includes(c1Role);
          const c2IsUnassigned = hasC2 && !roleOptions.includes(c2Role);

          let c1MatchesRole = filterRoles.length === 0 || (filterRoles.includes('sin-asignar') && c1IsUnassigned) || filterRoles.includes(c1Role);
          let c2MatchesRole = filterRoles.length === 0 || (filterRoles.includes('sin-asignar') && c2IsUnassigned) || filterRoles.includes(c2Role);

          const c1Matches = hasC1 && c1MatchesRole && (filterTurn === 'all' || c1Turn.includes(filterTurn));
          const c2Matches = hasC2 && c2MatchesRole && (filterTurn === 'all' || c2Turn.includes(filterTurn));

          const isC1Papeles = s.cargo1_en_papeles === 'true';
          const isC2Papeles = s.cargo2_en_papeles === 'true';

          let activeCargosCount = 0;
          if (c1Matches && !isC1Papeles && s.cargo1_name && !s.cargo1_baja) activeCargosCount++;
          if (c2Matches && !isC2Papeles && s.cargo2_name && !s.cargo2_baja) activeCargosCount++;

          if (activeCargosCount === 2) stats.cargos.doble++;
          else if (activeCargosCount === 1) stats.cargos.simple++;
      });
      return stats;
  };

  if (!canAccess) return <div className="p-10 text-center text-gray-400 font-bold">⛔ Acceso restringido.</div>;

  const currentStats = calculateStats();
  const totalCargosReales = currentStats.cargos.simple + (currentStats.cargos.doble * 2);

  const editingStaffIncomplete = Boolean(
    editingStaff && (
      !editingStaff?.dni ||
      (isSchool
        ? (!editingStaff?.cargo1_role && !editingStaff?.role) || !editingStaff?.modality
        : !(editingStaff?.role || editingStaff?.cargo1_role) ||
          !(editingStaff?.fechaInicioActividades || editingStaff?.fechaIngreso)
      )
    )
  );

  const handleDeleteAbsence = async (id) => {
      if(window.confirm("⚠️ ¿Seguro que querés eliminar este registro de inasistencia?")) {
          try {
              await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'absences', id));
          } catch (err) {
              alert("Error al borrar: " + err.message);
          }
      }
  };

  const getBusinessDays = (startDateStr, endDateStr) => {
      const dates = [];
      let current = new Date(startDateStr + 'T12:00:00');
      const end = new Date(endDateStr + 'T12:00:00');
      
      while (current <= end) {
          const dayOfWeek = current.getDay();
          if (dayOfWeek !== 0 && dayOfWeek !== 6) {
              dates.push(current.toISOString().split('T')[0]);
          }
          current.setDate(current.getDate() + 1);
      }
      return dates;
  };

  const handleSaveAbsence = async () => {
    if (!selectedStaffForAbsence || !absenceCode || !absenceDate) {
        alert("Por favor completá los campos obligatorios (Persona, Fecha de Inicio y Código).");
        return;
    }

    let diasAProcesar = [absenceDate];
    if (isRange && absenceEndDate) {
        if (new Date(absenceEndDate) < new Date(absenceDate)) {
            alert("La fecha de finalización no puede ser anterior a la de inicio.");
            return;
        }
        diasAProcesar = getBusinessDays(absenceDate, absenceEndDate);
        if (diasAProcesar.length === 0) {
            alert("El rango seleccionado no contiene días hábiles (Lunes a Viernes).");
            return;
        }
    }

    try {
        setProcessing(true);
        const absencesRef = collection(db, 'artifacts', appId, 'public', 'data', 'absences');
        
        const promises = diasAProcesar.map(fecha => {
            return addDoc(absencesRef, {
                staffId: selectedStaffForAbsence.id,
                staffName: `${selectedStaffForAbsence.lastName}, ${selectedStaffForAbsence.firstName}`,
                role: getNormRole(selectedStaffForAbsence.cargo1_role || selectedStaffForAbsence.role),
                code: absenceCode,
                description: CODIGOS_FALTAS[absenceCode],
                date: fecha,
                month: fecha.substring(0, 7),
                year: fecha.substring(0, 4),
                turn: absenceTurn, 
                notes: absenceNotes.trim(), 
                createdAt: serverTimestamp()
            });
        });

        await Promise.all(promises);
        
        alert(`✅ Se registraron ${diasAProcesar.length} día(s) de inasistencia para ${selectedStaffForAbsence.lastName}`);
        
        setShowAbsenceForm(false);
        setSelectedStaffForAbsence(null);
        setAbsenceCode('');
        setAbsenceEndDate('');
        setIsRange(false);
        setAbsenceTurn('Ambos');
        setAbsenceNotes('');
    } catch (err) {
        alert("Error al guardar la inasistencia: " + err.message);
    } finally {
        setProcessing(false);
    }
  };

  const absencesForMonth = allAbsences.filter(a => a.month === summaryMonth);
  
  const staffAbsenceStats = {};
  absencesForMonth.forEach(abs => {
      if (!staffAbsenceStats[abs.staffId]) {
          staffAbsenceStats[abs.staffId] = {
              name: abs.staffName,
              role: abs.role,
              total: 0,
              codes: {}
          };
      }
      staffAbsenceStats[abs.staffId].total += 1;
      staffAbsenceStats[abs.staffId].codes[abs.code] = (staffAbsenceStats[abs.staffId].codes[abs.code] || 0) + 1;
  });
  
  const sortedStaffStats = Object.values(staffAbsenceStats).sort((a, b) => a.name.localeCompare(b.name));

  const imprimirResumenMensual = () => {
      if (sortedStaffStats.length === 0) return alert("No hay inasistencias registradas en este mes.");
      
      const [year, month] = summaryMonth.split('-');
      const mesNombre = new Date(year, parseInt(month)-1, 1).toLocaleString('es-AR', { month: 'long' });

      let html = `<html><head><title>Resumen de Inasistencias</title>
      <style>
          @import url('https://fonts.googleapis.com/css2?family=Roboto:wght@400;700;900&display=swap');
          body { font-family: 'Roboto', sans-serif; padding: 20px; color: #1e293b; font-size: 11px; }
          .header { text-align: center; border-bottom: 2px solid #ea580c; padding-bottom: 15px; margin-bottom: 20px; }
          h1 { color: #ea580c; margin: 0; font-size: 20px; text-transform: uppercase; }
          table { width: 100%; border-collapse: collapse; margin-top: 10px; }
          th { background: #fff7ed; color: #c2410c; padding: 10px; border: 1px solid #fed7aa; text-transform: uppercase; font-weight: 900; text-align: left; }
          td { padding: 10px; border: 1px solid #fed7aa; }
          .totales { font-weight: 900; color: #ea580c; font-size: 14px; text-align: center; }
          .badge { background: #ffedd5; padding: 3px 6px; border-radius: 4px; border: 1px solid #fdba74; font-weight: bold; font-size: 9px; margin-right: 4px; }
      </style></head><body>
      
      <div class="header">
          <h1>Resumen Institucional de Inasistencias</h1>
          <p style="font-size: 14px; font-weight: bold; margin-top: 5px; text-transform: uppercase;">Período: ${mesNombre} ${year}</p>
      </div>

      <table>
          <thead><tr>
              <th>Personal</th>
              <th>Rol / Función</th>
              <th style="text-align: center;">Total Días</th>
              <th>Detalle por Artículo</th>
          </tr></thead>
          <tbody>`;

      sortedStaffStats.forEach(s => {
          const detailStr = Object.entries(s.codes).map(([code, count]) => `<span class="badge">Art. ${code}: ${count}</span>`).join(' ');
          html += `<tr>
              <td style="font-weight: 900; text-transform: uppercase;">${s.name}</td>
              <td style="color: #64748b;">${s.role}</td>
              <td class="totales">${s.total}</td>
              <td>${detailStr}</td>
          </tr>`;
      });

      html += `</tbody></table>
      <p style="text-align: right; font-size: 9px; margin-top: 20px; color: #94a3b8;">
          ${getInstitutionName(institutionConfig)} - Generado el ${new Date().toLocaleString('es-AR')}
      </p></body></html>`;

      const iframe = document.createElement('iframe');
      iframe.style.display = 'none';
      document.body.appendChild(iframe);
      const doc = iframe.contentWindow.document; doc.open(); doc.write(html); doc.close();
      setTimeout(() => { iframe.contentWindow.focus(); iframe.contentWindow.print(); document.body.removeChild(iframe); }, 500);
  };
  
  return (
    <div className="space-y-3 sm:space-y-4 animate-in fade-in pb-24 px-2 sm:px-3 md:px-4 pt-2 sm:pt-4 min-w-0">
        
        {/* ENCABEZADO CON CONTADOR EN VIVO (PERSONAS Y CARGOS) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between bg-white p-3 sm:p-4 rounded-2xl sm:rounded-3xl border border-violet-100 shadow-sm gap-3">
            <div className="flex flex-wrap items-center gap-2 sm:gap-4 min-w-0">
                <h3 className="font-black text-violet-900 uppercase italic text-xl">Personal</h3>
                
                <div className="flex flex-wrap gap-2">
                    <div className="bg-orange-100 text-orange-700 px-3 py-2 rounded-xl font-black text-[10px] md:text-xs flex items-center gap-1.5 border border-orange-200 shadow-sm uppercase tracking-widest" title="Cantidad de personas físicas activas">
                        <User size={14}/> {isSchool
                            ? filteredStaff.filter(s => !s.cargo1_baja || !s.cargo2_baja).length
                            : filteredStaff.filter(s => !s.baja && !s.fechaBaja).length
                        } {filteredStaff.length === 1 ? 'Persona' : 'Personas'}
                    </div>

                    {isSchool && (
                        <div className="bg-emerald-100 text-emerald-800 px-3 py-2 rounded-xl font-black text-[10px] md:text-xs flex items-center gap-1.5 border border-emerald-200 shadow-sm uppercase tracking-widest" title="Cantidad total de cargos ejercidos activos">
                            {totalCargosReales} {totalCargosReales === 1 ? 'Cargo Activo' : 'Cargos Activos'}
                        </div>
                    )}
                </div>
            </div>
            
            <div className="grid grid-cols-5 sm:flex sm:flex-wrap gap-2 w-full sm:w-auto">
                {institutionConfig?.staffSettings?.scheduleEnabled && (
                  <button type="button" onClick={() => setShowScheduleView(true)} className="col-span-2 sm:col-span-1 justify-center px-3 py-3 sm:py-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 font-black text-[10px] uppercase tracking-wide flex items-center gap-2" title="Abrir la planilla semanal de organización horaria">
                    <CalendarIcon size={17}/> Horarios
                  </button>
                )}
                <button 
                    onClick={() => setShowPrintOptions(true)} 
                    className="flex items-center justify-center bg-white text-blue-600 border border-blue-200 p-3 rounded-xl sm:rounded-2xl shadow-sm hover:bg-blue-50 transition" 
                    title="Elegir las columnas y configurar la planilla para imprimir"
                >
                    <Grid size={20}/>
                </button>
                <button onClick={() => imprimirFichasDocentes(filteredStaff)} className="flex items-center justify-center bg-white text-violet-600 border border-violet-200 p-3 rounded-xl sm:rounded-2xl shadow-sm hover:bg-violet-50 transition" title="Imprimir una ficha individual por cada persona del listado"><Printer size={20}/></button>
                
                <button
                    type="button"
                    onClick={() => setShowBulkImport(true)}
                    className="flex items-center justify-center p-3 bg-emerald-100 text-emerald-700 rounded-xl sm:rounded-2xl hover:bg-emerald-200 transition"
                    title="Carga masiva: descargar plantilla, consultar instrucciones e importar personal y usuarios"
                    aria-label="Carga masiva de personal y usuarios"
                >
                    <UploadCloud size={20}/>
                </button>

                <button onClick={()=>{setEditingStaff(null); setPhotoPreview(null); setShowStaffForm(true);}} className="flex items-center justify-center bg-violet-600 text-white p-3 rounded-xl sm:rounded-2xl shadow-lg" title="Agregar una persona al registro de Personal" aria-label="Agregar personal"><Plus size={20}/></button>
            </div>
        </div>

        {showScheduleView ? (
          <StaffScheduleGrid
            db={db}
            appId={appId}
            staff={filteredStaff}
            weekdays={institutionConfig?.staffWeekdays || ['Lunes','Martes','Miércoles','Jueves','Viernes']}
            canEdit={canAccess}
            onBack={() => setShowScheduleView(false)}
            institutionConfig={institutionConfig}
          />
        ) : <>
        {/* ACCIONES DE AUSENTISMO HORIZONTALES */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-stretch gap-2 mr-1 md:mr-3 pr-1 md:pr-3">
            <button 
                onClick={() => setShowAbsenceForm(true)} 
                className="justify-center bg-orange-100 text-orange-700 border border-orange-200 p-3 rounded-xl sm:rounded-2xl shadow-sm hover:bg-orange-200 transition flex items-center gap-2 font-black uppercase text-[10px] tracking-widest"
                title="Registrar Inasistencias"
            >
                <UserCheck size={20}/>
                <span className="hidden md:inline">Faltas</span>
            </button>

            <button 
                onClick={() => setShowAbsencesSummary(true)} 
                className="justify-center bg-violet-100 text-violet-700 border border-violet-200 p-3 rounded-xl sm:rounded-2xl shadow-sm hover:bg-violet-200 transition flex items-center gap-2 font-black uppercase text-[10px] tracking-widest"
                title="Resumen Mensual de Inasistencias"
            >
                <PieChart size={20}/>
                <span className="hidden md:inline">Resumen</span>
            </button>
        </div>

        {/* BARRA DE FILTROS */}
        <div className="space-y-2">
            <div className="bg-white p-2 rounded-2xl border border-gray-100 flex items-center gap-2 shadow-sm">
                <Search size={18} className="ml-2 text-gray-300"/>
                <input
                    value={staffFilterText}
                    onChange={e=>setStaffFilterText(e.target.value)}
                    placeholder="Buscar por apellido, nombre o DNI..."
                    className="w-full p-2 outline-none text-sm font-bold text-gray-700 bg-transparent"
                />
                {staffFilterText && (
                    <button onClick={()=>setStaffFilterText('')} className="pr-2 text-gray-400 hover:text-gray-600" title="Borrar el texto de búsqueda">
                        <X size={16}/>
                    </button>
                )}
            </div>

            <div className="flex flex-wrap gap-2 pb-1 items-center">
                {isSchool && (
                    <select
                        value={filters.modality}
                        onChange={e=>setFilters({...filters, modality: e.target.value})}
                        className="flex-1 min-w-[135px] max-w-full bg-white text-gray-700 text-xs p-3 rounded-xl font-bold border border-gray-200 shadow-sm outline-none"
                    >
                        <option value="all">Modalidad: Todas</option>
                        <option value="Sede">Sede</option>
                        <option value="Inclusión">Inclusión</option>
                    </select>
                )}

                <select
                    value="default"
                    onChange={e => {
                        const val = e.target.value;
                        if (val !== 'default' && !filters.roles.includes(val)) {
                            setFilters({...filters, roles: [...filters.roles, val]});
                        }
                    }}
                    className="flex-1 min-w-[145px] max-w-full bg-white text-violet-700 text-xs p-3 rounded-xl font-bold border border-violet-200 shadow-sm outline-none cursor-pointer"
                >
                    <option value="default">+ Agregar Rol...</option>
                    <option value="sin-asignar">⚠️ Sin Asignar / Error</option>
                    {roleOptions.map(r => <option key={r} value={r}>{r}</option>)}
                </select>

                {isSchool && (
                    <select
                        value={filters.turn}
                        onChange={e=>setFilters({...filters, turn: e.target.value})}
                        className="flex-1 min-w-[135px] max-w-full bg-white text-gray-700 text-xs p-3 rounded-xl font-bold border border-gray-200 shadow-sm outline-none"
                    >
                        <option value="all">Turno: Todos</option>
                        {turnOptions.map(t => (
                            <option key={t.id} value={t.id}>{t.name}</option>
                        ))}
                    </select>
                )}

                {isSchool && (
                    <select
                        value={filters.subsidized}
                        onChange={e => setFilters({...filters, subsidized: e.target.value})}
                        className="flex-1 min-w-[145px] max-w-full bg-white text-gray-700 text-xs p-3 rounded-xl font-bold border border-gray-200 shadow-sm outline-none cursor-pointer"
                    >
                        <option value="all">Subvención: Todas</option>
                        <option value="yes">Mecanizada (Subv.)</option>
                        <option value="no">No Subvencionada (DENO)</option>
                        <option value="fuera">Fuera de Planta / Papeles</option>
                    </select>
                )}

                <button
                    onClick={() => setFilters({ modality: 'all', roles: [], turn: 'all', subsidized: 'all' })}
                    className="px-4 py-3 rounded-xl bg-red-50 text-red-600 text-xs font-bold border border-red-100 shadow-sm hover:bg-red-100 transition" title="Quitar todos los filtros aplicados"
                >
                    Limpiar
                </button>
            </div>

            {filters.roles.length > 0 && (
                <div className="flex flex-wrap gap-2 animate-in fade-in mt-1 mb-2">
                    {filters.roles.map(r => (
                        <span key={r} className="bg-violet-100 text-violet-800 text-[10px] font-black px-2 py-1.5 rounded-lg flex items-center gap-1 border border-violet-200 shadow-sm">
                            {r === 'sin-asignar' ? '⚠️ Sin Asignar' : r}
                            <button
                                onClick={() => setFilters({...filters, roles: filters.roles.filter(role => role !== r)})}
                                className="hover:text-red-500 transition-colors bg-white rounded-full p-0.5 ml-1" title={`Quitar el filtro ${r}`}
                            >
                                <X size={10}/>
                            </button>
                        </span>
                    ))}
                </div>
            )}
        </div>

        {/* LISTADO DE PERSONAL */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2 sm:gap-3 pb-24 mt-2">
            {filteredStaff.map(s => {
                const tieneSub = s.cargo1_subsidized === 'true' || s.cargo2_subsidized === 'true' || s.isSubsidized === 'true';

                const c1Role = getNormRole(s.cargo1_role || s.role);
                const c2Role = getNormRole(s.cargo2_role);

                const hasC1 = Boolean((s.cargo1_name && s.cargo1_name.trim()) || c1Role || (s.cargo1_turn && s.cargo1_turn.trim()));
                const hasC2 = Boolean((s.cargo2_name && s.cargo2_name.trim()) || c2Role || (s.cargo2_turn && s.cargo2_turn.trim()));

                const c1Baja = Boolean(s.cargo1_baja);
                const c2Baja = Boolean(s.cargo2_baja);
                const estaDadoDeBajaTotal = isSchool
                    ? ((hasC1 ? c1Baja : true) && (hasC2 ? c2Baja : true))
                    : Boolean(s.baja || s.fechaBaja);

                const schoolNeedsRoleFix =
                    !hasC1 ||
                    !roleOptions.includes(c1Role) ||
                    (hasC2 && !roleOptions.includes(c2Role));

                const nonSchoolRole = getNormRole(s.role || s.cargo1_role);
                const nonSchoolNeedsRoleFix = !nonSchoolRole || !roleOptions.includes(nonSchoolRole);

                const needsRoleFix = isSchool ? schoolNeedsRoleFix : nonSchoolNeedsRoleFix;
                const workDays = getStaffWorkDays(s);

                return (
                    <div
                        key={s.id}
                        onClick={() => { setViewingStaff(s); setViewingStaffTab('personales'); }}
                        className={`p-3 sm:p-4 rounded-2xl sm:rounded-[25px] border transition-all cursor-pointer group relative flex items-start sm:items-center gap-3 sm:gap-4 min-w-0 ${
                            estaDadoDeBajaTotal
                                ? 'bg-gray-100 border-gray-300 opacity-60 grayscale'
                                : 'bg-white border-gray-100 hover:border-violet-300 shadow-sm'
                        }`}
                    >
                        <div className="w-12 h-12 sm:w-16 sm:h-16 bg-violet-50 rounded-xl sm:rounded-2xl flex items-center justify-center font-black text-violet-300 overflow-hidden border-2 border-violet-100 shrink-0 relative">
                            {s.photoUrl ? <img src={s.photoUrl} className="w-full h-full object-cover"/> : s.firstName?.[0]}
                            {isSchool && tieneSub && (
                                <div className="absolute -top-1 -right-1 w-4 h-4 bg-emerald-500 rounded-full border-2 border-white shadow-sm" title="Subvencionada"></div>
                            )}
                        </div>

                        <div className="flex-1 min-w-0">
                            <div className="flex gap-2 items-center flex-wrap">
                                <h4 className="font-bold text-gray-800 text-xs sm:text-sm uppercase leading-snug break-words">
                                    {s.lastName}, {s.firstName}
                                </h4>

                                {isSchool && (
                                    <span className={`text-[8px] px-2 py-0.5 rounded-md font-black uppercase ${
                                        s.modality === 'Inclusión'
                                            ? 'bg-indigo-100 text-indigo-700'
                                            : 'bg-orange-100 text-orange-700'
                                    }`}>
                                        {s.modality || 'Sede'}
                                    </span>
                                )}

                                {getLinkedUser(s) ? (
                                    <span className="text-[8px] px-2 py-0.5 rounded-md font-black uppercase bg-emerald-100 text-emerald-700 flex items-center gap-1">
                                        <CheckCircle2 size={10}/> Usuario vinculado
                                    </span>
                                ) : (
                                    <span className="text-[8px] px-2 py-0.5 rounded-md font-black uppercase bg-amber-100 text-amber-700 flex items-center gap-1">
                                        <AlertCircle size={10}/> Sin usuario
                                    </span>
                                )}

                                {estaDadoDeBajaTotal && (
                                    <span className="bg-red-100 text-red-700 text-[9px] font-black px-2 py-0.5 rounded-lg border border-red-200">
                                        BAJA
                                    </span>
                                )}

                                {needsRoleFix && (
                                    <span className="bg-red-100 text-red-700 text-[9px] font-black px-2 py-0.5 rounded-lg border border-red-200 animate-pulse">
                                        ⚠️ ASIGNAR ROL
                                    </span>
                                )}
                            </div>

                            <div className="flex flex-wrap gap-x-2 gap-y-1 text-[10px] mt-1 text-gray-500 font-bold">
                                {s.dni && <span>DNI: {s.dni}</span>}
                                <span className="text-violet-500">
                                    Anti: {getStaffSeniority(s)}
                                </span>
                            </div>

                            {isSchool ? (
                                <p className="text-[10px] font-black uppercase mt-1 truncate">
                                    {hasC1 ? (
                                        <span className={s.cargo1_subsidized === 'true' ? 'text-emerald-600' : s.cargo1_subsidized === 'fuera' ? 'text-amber-600' : 'text-slate-400'}>
                                            C1: {getNormRole(s.cargo1_role || s.role)} ({s.cargo1_turn || '-'})
                                            {s.cargo1_subsidized === 'true' ? ' (MECA)' : s.cargo1_subsidized === 'fuera' ? ' (PAPELES)' : ' (DENO)'}
                                            {s.cargo1_baja && <b className="text-red-500 ml-1">[Baja: {getSafeDate(s.cargo1_baja)}]</b>}
                                        </span>
                                    ) : (
                                        <span className="text-gray-300">NO TRABAJA (C1)</span>
                                    )}

                                    {hasC2 ? (
                                        <>
                                            <span className="text-gray-300 mx-1">|</span>
                                            <span className={s.cargo2_subsidized === 'true' ? 'text-emerald-600' : s.cargo2_subsidized === 'fuera' ? 'text-amber-600' : 'text-slate-400'}>
                                                C2: {getNormRole(s.cargo2_role)} ({s.cargo2_turn || '-'})
                                                {s.cargo2_subsidized === 'true' ? ' (MECA)' : s.cargo2_subsidized === 'fuera' ? ' (PAPELES)' : ' (DENO)'}
                                                {s.cargo2_baja && <b className="text-red-500 ml-1">[Baja: {getSafeDate(s.cargo2_baja)}]</b>}
                                            </span>
                                        </>
                                    ) : (
                                        <span className="text-gray-300"> | NO TRABAJA (C2)</span>
                                    )}
                                </p>
                            ) : (
                                <div className="mt-1 space-y-0.5">
                                    <p className="text-[10px] font-black text-violet-700 uppercase truncate">
                                        {nonSchoolRole || 'Rol pendiente'}
                                    </p>
                                    <p className="text-[9px] text-slate-500 font-bold truncate">
                                        {workDays.length ? workDays.join(' · ') : 'Sin días cargados'}
                                        {' · '}
                                        {s.weeklyHours || s.horasSemanales || '-'} hs semanales
                                    </p>
                                </div>
                            )}
                        </div>

                        <div className="self-center shrink-0 rounded-xl bg-violet-50 text-violet-600 p-2"><Eye size={17}/></div>
                    </div>
                );
            })}
        </div>

        {/* MODAL LECTURA LEGAJO */}
        {viewingStaff && !showStaffForm && (
            <div className="fixed inset-0 bg-black/60 z-[100] flex items-end sm:items-center justify-center sm:p-4 backdrop-blur-sm" onClick={() => setViewingStaff(null)}>
                <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col h-[94dvh] sm:h-auto max-h-[94dvh] sm:max-h-[90vh] animate-in zoom-in-95" onClick={(e) => e.stopPropagation()}>
                    
                    <div className="bg-violet-800 p-4 sm:p-6 text-white relative shrink-0">
                        <div className="absolute top-4 right-14 flex gap-2">
                            <button 
                              onClick={() => { setEditingStaff(viewingStaff); setPhotoPreview(viewingStaff.photoUrl || null); setShowStaffForm(true); }} 
                              className="bg-white/20 p-2 rounded-full hover:bg-white/40 transition flex items-center gap-1 text-xs font-bold"
                              title="Editar ficha"
                            >
                                <Edit3 size={18}/>
                            </button>
                        </div>
                        <button onClick={()=>setViewingStaff(null)} className="absolute top-4 right-4 bg-white/20 p-1.5 rounded-full hover:bg-white/40 transition" title="Cerrar la ficha de Personal"><X size={20}/></button>
                        <div className="flex gap-3 sm:gap-5 items-center min-w-0">
                            <div className="w-14 h-14 sm:w-20 sm:h-20 rounded-xl sm:rounded-2xl bg-white/20 border-4 border-white/10 overflow-hidden flex items-center justify-center shadow-lg shrink-0">
                                {viewingStaff.photoUrl ? <img src={viewingStaff.photoUrl} className="w-full h-full object-cover"/> : <div className="text-4xl font-black text-white/50">{viewingStaff?.firstName?.[0] || '👤'}</div>}
                            </div>
                            <div>
                                <h2 className="text-lg sm:text-2xl font-black uppercase tracking-tight break-words">{viewingStaff?.lastName}, {viewingStaff?.firstName}</h2>
                                {isSchool && (
                                  <p className="text-orange-300 font-bold text-xs uppercase tracking-widest">
                                    {viewingStaff?.modality || 'Sede'}
                                  </p>
                                )}
                                <span className="bg-white/20 px-3 py-1 rounded-lg text-[10px] font-bold inline-block mt-2">
                                  DNI: {viewingStaff?.dni || '-'}
                                </span>
                            </div>
                        </div>
                    </div>
                    
                    <div className="shrink-0 bg-white border-b border-slate-200 px-3 pt-3 pb-2">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            {[
                                { id: 'personales', label: 'Datos personales' },
                                { id: 'laboral', label: 'Información laboral' },
                                { id: 'cuenta', label: 'Cuenta CENTRA' },
                                { id: 'inasistencias', label: 'Inasistencias' }
                            ].map(tab => (
                                <button key={tab.id} type="button" onClick={() => setViewingStaffTab(tab.id)}
                                    className={`min-h-[42px] rounded-xl px-2 py-2 text-[10px] sm:text-xs font-black transition ${viewingStaffTab === tab.id ? 'bg-violet-700 text-white shadow-md' : 'bg-slate-100 text-slate-600 hover:bg-violet-50'}`}>
                                    {tab.label}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="p-3 sm:p-6 overflow-y-auto overscroll-contain bg-gray-50 flex-1 min-h-0 space-y-3 sm:space-y-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
                        <div className={viewingStaffTab === 'personales' ? 'space-y-3' : 'hidden'}>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3">
                            <div className="bg-white p-3 rounded-2xl border border-gray-200 shadow-sm"><p className="text-[9px] text-gray-400 font-bold uppercase mb-1">Nacimiento</p><p className="font-black text-slate-800 text-xs">{getSafeDate(viewingStaff.birthDate)}</p></div>
                            <div className="bg-white p-3 rounded-2xl border border-gray-200 shadow-sm"><p className="text-[9px] text-gray-400 font-bold uppercase mb-1">Celular</p><p className="font-black text-slate-800 text-xs">{viewingStaff.phone || '-'}</p></div>
                        </div>
                        </div>

                        <div className={viewingStaffTab === 'cuenta' ? 'space-y-3' : 'hidden'}>
                        <div className={`${getLinkedUser(viewingStaff) ? 'bg-emerald-50 border-emerald-100' : 'bg-amber-50 border-amber-100'} p-4 rounded-2xl border shadow-sm`}>
                            <div className="flex items-center justify-between gap-3">
                                <div>
                                    <p className="text-[9px] font-black uppercase ${getLinkedUser(viewingStaff) ? 'text-emerald-700' : 'text-amber-700'}">Cuenta de CENTRA</p>
                                    {getLinkedUser(viewingStaff) ? (
                                      <>
                                        <p className="font-black text-slate-800 text-sm mt-1">{getLinkedUser(viewingStaff).fullName || `${getLinkedUser(viewingStaff).firstName || ''} ${getLinkedUser(viewingStaff).lastName || ''}`.trim()}</p>
                                        <p className="text-[9px] text-slate-500 font-semibold">{getLinkedUser(viewingStaff).username || getLinkedUser(viewingStaff).email || 'Cuenta vinculada'}</p>
                                      </>
                                    ) : (
                                      <p className="font-black text-amber-800 text-sm mt-1">Sin usuario vinculado</p>
                                    )}
                                </div>
                                <span className={`px-2 py-1 rounded-lg text-[8px] font-black uppercase ${getLinkedUser(viewingStaff) ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                                  {getLinkedUser(viewingStaff) ? 'VINCULADO' : 'PENDIENTE'}
                                </span>
                            </div>
                        </div>
                        </div>

                        <div className={viewingStaffTab === 'laboral' ? 'space-y-3' : 'hidden'}>
                        {isSchool ? (
                            <div className="bg-violet-50 p-4 rounded-2xl border border-violet-100 shadow-sm space-y-3">
                                <div className="flex justify-between text-xs border-b border-violet-200 pb-2">
                                    <span className="font-bold text-gray-500">
                                        Inicio de actividades: {getSafeDate(getStaffStartDate(viewingStaff))}
                                    </span>
                                    <span className="font-black text-violet-700">
                                        Antigüedad: {getStaffSeniority(viewingStaff)}
                                    </span>
                                </div>

                                {Boolean((viewingStaff.cargo1_name && viewingStaff.cargo1_name.trim()) || viewingStaff.cargo1_role || viewingStaff.role) && (
                                    <div className={`bg-white p-3 rounded-lg border ${viewingStaff.cargo1_baja ? 'border-red-300 bg-red-50/50' : 'border-violet-200 shadow-sm'} text-xs relative`}>
                                        <div className="flex justify-between items-center mb-1">
                                            <span className="font-black text-violet-900 uppercase">
                                                C1: {getNormRole(viewingStaff.cargo1_role || viewingStaff.role)}
                                                {viewingStaff.cargo1_baja && (
                                                    <span className="bg-red-200 text-red-800 px-1.5 py-0.5 rounded text-[8px] ml-1">
                                                        BAJA: {getSafeDate(viewingStaff.cargo1_baja)}
                                                    </span>
                                                )}
                                            </span>
                                            <span className={`text-[8px] font-bold px-1.5 py-0.5 rounded ${viewingStaff.cargo1_subsidized === 'true' ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-200 text-gray-500'}`}>
                                                {viewingStaff.cargo1_subsidized === 'true' ? 'MECA' : 'DENO'}
                                            </span>
                                        </div>
                                        <p className="font-bold text-gray-700">{viewingStaff.cargo1_name}</p>
                                        <p className="text-gray-500 text-[10px]">
                                            N° {viewingStaff.cargo1_numero || '-'} | {viewingStaff.cargo1_type || '-'} | {viewingStaff.cargo1_turn || '-'}
                                        </p>
                                        <p className="text-[9px] text-violet-400 mt-1 font-bold">
                                            Alta: {getSafeDate(viewingStaff.cargo1_ingreso)}
                                        </p>
                                    </div>
                                )}

                                {Boolean((viewingStaff.cargo2_name && viewingStaff.cargo2_name.trim()) || viewingStaff.cargo2_role) && (
                                    <div className={`bg-white p-3 rounded-lg border ${viewingStaff.cargo2_baja ? 'border-red-300 bg-red-50/50' : 'border-violet-200 shadow-sm'} text-xs relative`}>
                                        <div className="flex justify-between items-center mb-1">
                                            <span className="font-black text-violet-900 uppercase">
                                                C2: {getNormRole(viewingStaff.cargo2_role)}
                                                {viewingStaff.cargo2_baja && (
                                                    <span className="bg-red-200 text-red-800 px-1.5 py-0.5 rounded text-[8px] ml-1">
                                                        BAJA: {getSafeDate(viewingStaff.cargo2_baja)}
                                                    </span>
                                                )}
                                            </span>
                                            <span className={`text-[8px] font-bold px-1.5 py-0.5 rounded ${viewingStaff.cargo2_subsidized === 'true' ? 'bg-emerald-100 text-emerald-700' : 'bg-gray-200 text-gray-500'}`}>
                                                {viewingStaff.cargo2_subsidized === 'true' ? 'MECA' : 'DENO'}
                                            </span>
                                        </div>
                                        <p className="font-bold text-gray-700">{viewingStaff.cargo2_name}</p>
                                        <p className="text-gray-500 text-[10px]">
                                            N° {viewingStaff.cargo2_numero || '-'} | {viewingStaff.cargo2_type || '-'} | {viewingStaff.cargo2_turn || '-'}
                                        </p>
                                        <p className="text-[9px] text-violet-400 mt-1 font-bold">
                                            Alta: {getSafeDate(viewingStaff.cargo2_ingreso)}
                                        </p>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div className="bg-violet-50 p-4 rounded-2xl border border-violet-100 shadow-sm space-y-3">
                                <div className="flex justify-between items-start gap-3">
                                    <div>
                                        <p className="text-[9px] font-black text-violet-700 uppercase">
                                            {isDayCenter ? 'Información laboral' : 'Información profesional'}
                                        </p>
                                        <p className="text-[16px] font-black text-slate-800 mt-1">
                                            {getNormRole(viewingStaff.role || viewingStaff.cargo1_role) || 'Rol pendiente'}
                                        </p>
                                    </div>
                                    <span className="bg-white text-violet-700 px-2 py-1 rounded-lg text-[9px] font-black border border-violet-200">
                                        {viewingStaff.weeklyHours || viewingStaff.horasSemanales || '-'} hs/sem.
                                    </span>
                                </div>

                                <div className="grid grid-cols-2 gap-2">
                                    <div className="bg-white p-3 rounded-xl border border-violet-100">
                                        <p className="text-[8px] font-black text-gray-400 uppercase">Inicio de actividades</p>
                                        <p className="text-xs font-bold text-slate-700 mt-1">
                                            {getSafeDate(getStaffStartDate(viewingStaff))}
                                        </p>
                                    </div>
                                    <div className="bg-white p-3 rounded-xl border border-violet-100">
                                        <p className="text-[8px] font-black text-gray-400 uppercase">Antigüedad</p>
                                        <p className="text-xs font-black text-violet-700 mt-1">
                                            {getStaffSeniority(viewingStaff)}
                                        </p>
                                    </div>
                                </div>

                                <div className="bg-white p-3 rounded-xl border border-violet-100">
                                    <p className="text-[8px] font-black text-gray-400 uppercase mb-2">
                                        Días de asistencia / trabajo
                                    </p>
                                    <div className="flex flex-wrap gap-1.5">
                                        {getStaffWorkDays(viewingStaff).length
                                            ? getStaffWorkDays(viewingStaff).map(day => (
                                                <span key={day} className="bg-violet-100 text-violet-700 px-2 py-1 rounded-lg text-[9px] font-black">
                                                    {day}
                                                </span>
                                            ))
                                            : <span className="text-[10px] text-slate-400 italic">Sin días cargados.</span>
                                        }
                                    </div>
                                </div>
                            </div>
                        )}
                        </div>

                        {viewingStaffTab === 'laboral' && isSchool && ['Docente', 'Auxiliar', 'Preceptora', 'DAI', 'Inclusión'].some(role => 
                            (viewingStaff.cargo1_role || viewingStaff.role || '').includes(role) || 
                            (viewingStaff.cargo2_role || '').includes(role)
                        ) && (
                            <div className="bg-emerald-50 p-4 rounded-2xl border border-emerald-100 shadow-sm">
                                <h4 className="text-[10px] font-black text-emerald-600 uppercase mb-3 flex items-center gap-2">📍 Alumnos y Grupos Asignados</h4>
                                <div className="grid grid-cols-2 gap-2">
                                    {(() => {
                                        const myGroupsTM = [...new Set(students.filter(s => s.teacherIdMorning === viewingStaff.id || s.teacherId2Morning === viewingStaff.id || s.daiId === viewingStaff.id).map(s => s.groupMorning))].filter(Boolean);
                                        const myGroupsTT = [...new Set(students.filter(s => s.teacherIdAfternoon === viewingStaff.id || s.teacherId2Afternoon === viewingStaff.id || s.daiId === viewingStaff.id).map(s => s.groupAfternoon))].filter(Boolean);
                                        return (
                                            <>
                                                <div className="bg-white p-2 rounded-xl border border-emerald-100 text-center">
                                                    <p className="text-[8px] font-black text-gray-400 uppercase">T. Mañana</p>
                                                    <p className="font-bold text-emerald-700 text-xs">{myGroupsTM.length > 0 ? myGroupsTM.join(', ') : 'Ninguno'}</p>
                                                </div>
                                                <div className="bg-white p-2 rounded-xl border border-emerald-100 text-center">
                                                    <p className="text-[8px] font-black text-gray-400 uppercase">T. Tarde</p>
                                                    <p className="font-bold text-emerald-700 text-xs">{myGroupsTT.length > 0 ? myGroupsTT.join(', ') : 'Ninguno'}</p>
                                                </div>
                                            </>
                                        );
                                    })()}
                                </div>
                                <p className="text-[7px] text-emerald-400 mt-2 italic text-center">* Información vinculada por ID de seguridad</p>
                            </div>
                        )}

                        <div className={viewingStaffTab === 'inasistencias' ? 'space-y-3' : 'hidden'}>
                        <div className="bg-orange-50 p-4 rounded-2xl border border-orange-100 shadow-sm mt-2">
                            <div className="flex justify-between items-center mb-3">
                                <h4 className="text-[10px] font-black text-orange-600 uppercase flex items-center gap-2">
                                    <UserCheck size={14}/> Historial de Inasistencias
                                </h4>
                                <span className="bg-orange-200 text-orange-800 text-[9px] font-black px-2 py-0.5 rounded-lg">
                                    Total: {staffAbsences.length}
                                </span>
                            </div>

                           {staffAbsences.length === 0 ? (
                                <p className="text-[10px] text-orange-400 font-bold italic text-center py-2">
                                    No registra inasistencias cargadas.
                                </p>
                            ) : (
                                <div className="space-y-2 max-h-40 overflow-y-auto custom-scrollbar pr-1">
                                    {staffAbsences.map((falta) => (
                                        <div key={falta.id} className="bg-white p-2 rounded-xl border border-orange-200 flex justify-between items-center group/falta">
                                            <div className="flex items-center gap-2">
                                                <span className="bg-orange-500 text-white font-black text-[10px] px-2 py-1 rounded-lg uppercase">
                                                    {falta.code}
                                                </span>
                                                <div>
                                                    <p className="text-[10px] font-bold text-slate-700 leading-tight">
                                                        {falta.description} 
                                                        {falta.turn && <span className="bg-slate-100 text-slate-600 font-black text-[7px] px-1.5 py-0.5 rounded-md ml-1.5 border border-slate-200">{falta.turn.toUpperCase()}</span>}
                                                    </p>
                                                    <p className="text-[8px] text-slate-400 uppercase font-black flex justify-between items-center mt-0.5">
                                                        <span>{new Date(falta.date + 'T00:00:00').toLocaleDateString('es-AR')}</span>
                                                        {falta.notes && <span className="text-orange-600 italic font-bold normal-case truncate max-w-[180px]">“{falta.notes}”</span>}
                                                    </p>
                                                </div>
                                            </div>
                                            
                                            <button 
                                                onClick={() => handleDeleteAbsence(falta.id)} 
                                                className="text-red-300 hover:text-red-600 p-1.5 bg-red-50 rounded-lg opacity-0 group-hover/falta:opacity-100 transition-all"
                                                title="Eliminar registro"
                                            >
                                                <Trash2 size={12}/>
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                        </div>
                    </div>
                </div>
            </div>
        )}
        
        {/* MODAL EDICIÓN LEGAJO */}
        {showStaffForm && (
          <div className="fixed inset-0 bg-black/70 z-[150] flex items-end sm:items-center justify-center sm:p-4 backdrop-blur-md animate-in fade-in duration-300">
            <div className="bg-slate-50 rounded-t-3xl sm:rounded-[30px] w-full max-w-xl shadow-2xl h-[96dvh] sm:h-auto max-h-[96dvh] sm:max-h-[95vh] overflow-hidden flex flex-col border border-white/20">
              
              <div className="bg-violet-700 p-4 sm:p-5 text-white flex justify-between items-center gap-3 shrink-0">
                <div className="flex-1">
                  <h3 className="text-lg font-black uppercase italic tracking-tighter">
                    {editingStaff ? 'Editar Legajo' : 'Nuevo Personal'}
                  </h3>
                  {editingStaff && editingStaffIncomplete ? (
                    <div className="bg-amber-400 text-amber-900 text-[8px] font-black px-2 py-0.5 rounded-full inline-flex items-center gap-1 animate-pulse mt-1 uppercase">
                      ⚠️ Atención: Ficha incompleta. Completar datos para vinculación.
                    </div>
                  ) : (
                    <p className="text-[10px] opacity-70 font-bold uppercase">Configuración de ficha técnica</p>
                  )}
                </div>
                <button onClick={() => setShowStaffForm(false)} className="bg-white/20 p-2 rounded-full hover:bg-white/30 transition" title="Cerrar el formulario de Personal">
                  <X size={20} />
                </button>
              </div>

              {/* FORMULARIO */}
              <form id="staffForm" onSubmit={handleSaveStaff} className="overflow-y-auto overscroll-contain p-3 sm:p-6 space-y-3 sm:space-y-4 custom-scrollbar flex-1 min-h-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
                
                <div className="bg-blue-50 p-4 rounded-2xl border border-blue-100 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <p className="text-[10px] font-black text-blue-700 uppercase flex items-center gap-2">
                                <LinkIcon size={14}/> Cuenta de CENTRA
                            </p>
                            <p className="text-[9px] text-blue-500 font-semibold mt-1">
                                Todo el personal debe tener una cuenta para ingresar a CENTRA.
                            </p>
                        </div>
                        {getLinkedUser(editingStaff) ? (
                          <span className="shrink-0 bg-emerald-100 text-emerald-700 px-2 py-1 rounded-lg text-[8px] font-black uppercase flex items-center gap-1">
                            <CheckCircle2 size={12}/> Vinculado
                          </span>
                        ) : (
                          <span className="shrink-0 bg-amber-100 text-amber-700 px-2 py-1 rounded-lg text-[8px] font-black uppercase">
                            Pendiente
                          </span>
                        )}
                    </div>

                    <select
                        name="userId"
                        defaultValue={getLinkedUserId(editingStaff)}
                        required
                        className="p-3 bg-white rounded-xl w-full font-bold text-sm outline-none border border-blue-200 focus:ring-2 ring-blue-200"
                    >
                        <option value="">Seleccionar usuario de CENTRA...</option>
                        {getAvailableUsersForStaff(editingStaff).map(account => (
                            <option key={account.id} value={account.id}>
                                {account.lastName || ''}, {account.firstName || account.fullName || account.username}
                                {account.role ? ` — ${account.role}` : ''}
                            </option>
                        ))}
                    </select>

                    <p className="text-[8px] text-blue-500 font-medium">
                        No se guardan IDs manualmente. La vinculación queda registrada en ambos lados: usuario y Personal.
                    </p>
                </div>

                <div className="flex flex-col items-center mb-6">
                    <div className="w-24 h-24 rounded-3xl bg-violet-100 border-4 border-white shadow-md overflow-hidden relative group">
                        {photoPreview ? <img src={photoPreview} className="w-full h-full object-cover"/> : (editingStaff?.photoUrl ? <img src={editingStaff.photoUrl} className="w-full h-full object-cover"/> : <div className="flex items-center justify-center h-full text-violet-300"><User size={40}/></div>)}
                        <label className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition cursor-pointer">
                            <Camera className="text-white" size={24}/>
                            <input type="file" accept="image/*" className="hidden" onChange={handlePhotoChange}/>
                        </label>
                    </div>
                    <p className="text-[9px] font-black text-violet-400 uppercase mt-2">Tocar para cambiar foto</p>
                </div>

                <details open className="group bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                  <summary className="list-none p-4 flex justify-between items-center cursor-pointer hover:bg-slate-50 transition">
                    <span className="text-[11px] font-black text-violet-600 uppercase flex items-center gap-2"><User size={14}/> Datos de Identidad</span>
                    <ChevronDown size={16} className="group-open:rotate-180 transition-transform text-slate-400" />
                  </summary>
                  <div className="p-4 pt-0 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input name="lastName" defaultValue={editingStaff?.lastName || ""} placeholder="Apellido/s" required className="p-3 bg-slate-50 rounded-xl border-none outline-none font-bold text-sm focus:ring-2 ring-violet-200"/>
                    <input name="firstName" defaultValue={editingStaff?.firstName || ""} placeholder="Nombre/s" required className="p-3 bg-slate-50 rounded-xl border-none outline-none font-bold text-sm focus:ring-2 ring-violet-200"/>
                    <input name="dni" defaultValue={editingStaff?.dni || ""} placeholder="DNI sin puntos" className="p-3 bg-slate-50 rounded-xl border-none outline-none font-bold text-sm focus:ring-2 ring-violet-200"/>
                    <input name="birthDate" type="date" defaultValue={editingStaff?.birthDate || ""} className="p-3 bg-slate-50 rounded-xl border-none outline-none font-bold text-sm"/>
                    <input name="phone" defaultValue={editingStaff?.phone || ""} placeholder="Celular" className="p-3 bg-slate-50 rounded-xl border-none font-bold text-sm"/>
                    <input name="email" defaultValue={editingStaff?.email || ""} placeholder="Email" className="p-3 bg-slate-50 rounded-xl border-none font-bold text-sm"/>
                  </div>
                </details>

                <details className="group bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden mt-3">
                  <summary className="list-none p-4 flex justify-between items-center cursor-pointer hover:bg-slate-50 transition">
                    <span className="text-[11px] font-black text-blue-600 uppercase flex items-center gap-2"><MapPin size={14}/> Domicilio y Título</span>
                    <ChevronDown size={16} className="group-open:rotate-180 transition-transform text-slate-400" />
                  </summary>
                  <div className="p-4 pt-0 space-y-3">
                    <input name="address" defaultValue={editingStaff?.address || ""} placeholder="Dirección completa" className="p-3 bg-slate-50 rounded-xl border-none w-full font-bold text-sm"/>
                    <input name="emergencyContact" defaultValue={editingStaff?.emergencyContact || ""} placeholder="Contacto Emergencia (Nombre y Tel)" className="p-3 bg-red-50 text-red-700 rounded-xl border-none w-full font-bold text-sm placeholder:text-red-300"/>
                    <div className="grid grid-cols-2 gap-2">
                        <input name="degree" defaultValue={editingStaff?.degree || ""} placeholder="Título Obtenido" className="p-3 bg-slate-50 rounded-xl border-none font-bold text-sm"/>
                        <select name="studyStatus" defaultValue={editingStaff?.studyStatus || ""} className="p-3 bg-slate-50 rounded-xl border-none font-bold text-xs">
                            <option value="">Estado estudios...</option>
                            <option value="Completo">Completo</option>
                            <option value="Incompleto">Incompleto</option>
                            <option value="En curso">En curso</option>
                        </select>
                    </div>
                  </div>
                </details>

                {isSchool ? (
                  <>
                    {/* ================= ESCUELA ================= */}
                    <details open className="group bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                      <summary className="list-none p-4 flex justify-between items-center cursor-pointer hover:bg-slate-50 transition border-l-4 border-emerald-500">
                        <span className="text-[11px] font-black text-emerald-600 uppercase flex items-center gap-2">
                          <Briefcase size={14}/> Cargo Principal
                        </span>
                        <ChevronDown size={16} className="group-open:rotate-180 transition-transform text-slate-400" />
                      </summary>

                      <div className="p-4 pt-0 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <select name="modality" defaultValue={editingStaff?.modality || 'Sede'} className="p-3 bg-slate-50 rounded-xl border-none font-bold text-xs">
                            <option value="Sede">Modalidad: Sede</option>
                            <option value="Inclusión">Modalidad: Inclusión</option>
                            <option value="Ambos">Modalidad: Ambos</option>
                          </select>

                          <select
                            name="cargo1_subsidized"
                            defaultValue={editingStaff?.cargo1_subsidized || 'false'}
                            className={`p-3 rounded-xl border-none font-black text-xs ${editingStaff?.cargo1_subsidized === 'true' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-50 text-slate-500'}`}
                          >
                            <option value="false">DENO (No Subvencionado)</option>
                            <option value="true">MECA (Subvencionado)</option>
                            <option value="fuera">FUERA DE PLANTA (Papeles)</option>
                          </select>
                        </div>

                        <div className="grid grid-cols-[1fr,2fr] gap-2">
                          <input name="cargo1_numero" defaultValue={editingStaff?.cargo1_numero || ""} placeholder="N° Cargo" className="p-3 bg-slate-50 rounded-xl border-none font-bold text-sm"/>
                          <input name="cargo1_name" defaultValue={editingStaff?.cargo1_name || ""} placeholder="Nombre del Cargo" className="p-3 bg-slate-50 rounded-xl border-none font-bold text-sm"/>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="flex flex-col">
                            <label className="text-[7px] font-black text-slate-400 uppercase ml-2">Función / Rol</label>
                            <select
                              name="cargo1_role"
                              defaultValue={editingStaff?.cargo1_role || editingStaff?.role || ""}
                              className="p-3 bg-slate-50 rounded-xl border-none font-bold text-xs"
                              required
                            >
                              <option value="">Seleccionar Rol...</option>
                              {roleOptions.map(r => (
                                <option key={r} value={r}>{r}</option>
                              ))}
                            </select>
                          </div>

                          <div className="flex flex-col">
                            <label className="text-[7px] font-black text-slate-400 uppercase ml-2">Turno Horario</label>
                            <select name="cargo1_turn" defaultValue={editingStaff?.cargo1_turn || ""} className="p-3 bg-slate-50 rounded-xl border-none font-bold text-xs">
                              <option value="">Turno...</option>
                              {turnOptions.map(t => (
                                <option key={t.id} value={t.id}>{t.name}</option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="flex flex-col">
                          <label className="text-[7px] font-black text-slate-400 uppercase ml-2">Alta Cargo</label>
                          <input name="cargo1_ingreso" type="date" defaultValue={editingStaff?.cargo1_ingreso || ""} className="p-2 bg-slate-50 rounded-xl border-none font-bold text-xs"/>
                        </div>

                        <div className="flex flex-col bg-red-50 p-2.5 rounded-xl border border-red-100">
                          <label className="text-[8px] font-black text-red-600 uppercase ml-1">Fecha de Baja Cargo 1 (Dejar vacío si sigue activo)</label>
                          <input name="cargo1_baja" type="date" defaultValue={editingStaff?.cargo1_baja || ""} className="p-2 bg-white rounded-lg border border-red-200 font-bold text-xs mt-1"/>
                        </div>
                      </div>
                    </details>

                    <details className="group bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden mt-3">
                      <summary className="list-none p-4 flex justify-between items-center cursor-pointer hover:bg-slate-50 transition">
                        <span className="text-[11px] font-black text-slate-500 uppercase flex items-center gap-2">
                          <PlusCircle size={14}/> Cargo Secundario / Adicional
                        </span>
                        <ChevronDown size={16} className="group-open:rotate-180 transition-transform text-slate-400" />
                      </summary>

                      <div className="p-4 pt-0 space-y-3">
                        <div className="grid grid-cols-2 gap-2">
                          <input name="cargo2_numero" defaultValue={editingStaff?.cargo2_numero || ""} placeholder="N° Cargo" className="p-3 bg-slate-50 rounded-xl border-none font-bold text-sm w-full"/>
                          <input name="cargo2_name" defaultValue={editingStaff?.cargo2_name || ""} placeholder="Nombre Cargo" className="p-3 bg-slate-50 rounded-xl border-none font-bold text-sm w-full"/>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <select name="cargo2_role" defaultValue={editingStaff?.cargo2_role || ""} className="p-3 bg-slate-50 rounded-xl border-none font-bold text-xs w-full">
                            <option value="">Rol Cargo 2...</option>
                            {roleOptions.map(r => (
                              <option key={r} value={r}>{r}</option>
                            ))}
                          </select>

                          <select name="cargo2_subsidized" defaultValue={editingStaff?.cargo2_subsidized || 'false'} className="p-3 bg-slate-50 rounded-xl border-none font-bold text-xs w-full">
                            <option value="false">DENO (No Subvencionado)</option>
                            <option value="true">MECA (Subvencionado)</option>
                            <option value="fuera">FUERA DE PLANTA (Papeles)</option>
                          </select>
                        </div>

                        <div className="flex flex-col">
                          <label className="text-[7px] font-black text-slate-400 uppercase ml-2">Alta Cargo 2</label>
                          <input name="cargo2_ingreso" type="date" defaultValue={editingStaff?.cargo2_ingreso || ""} className="p-2 bg-slate-50 rounded-xl border-none font-bold text-xs"/>
                        </div>

                        <div className="flex flex-col bg-red-50 p-2.5 rounded-xl border border-red-100">
                          <label className="text-[8px] font-black text-red-600 uppercase ml-1">Fecha de Baja Cargo 2 (Dejar vacío si sigue activo)</label>
                          <input name="cargo2_baja" type="date" defaultValue={editingStaff?.cargo2_baja || ""} className="p-2 bg-white rounded-lg border border-red-200 font-bold text-xs mt-1"/>
                        </div>

                        <div className="flex items-center gap-2 px-2">
                          <input type="checkbox" name="cargo2_en_papeles" defaultChecked={editingStaff?.cargo2_en_papeles === 'true'} value="true" className="w-4 h-4 accent-violet-600"/>
                          <span className="text-[10px] font-bold text-gray-500 uppercase">¿Este cargo figura solo en papeles?</span>
                        </div>
                      </div>
                    </details>

                    <details className="group bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                      <summary className="list-none p-4 flex justify-between items-center cursor-pointer hover:bg-slate-50 transition">
                        <span className="text-[11px] font-black text-violet-500 uppercase flex items-center gap-2">
                          <Clock size={14}/> Ingreso y Antigüedad
                        </span>
                        <ChevronDown size={16} className="group-open:rotate-180 transition-transform text-slate-400" />
                      </summary>

                      <div className="p-4 pt-0 grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="text-[9px] font-black text-slate-400 uppercase ml-2 mb-1">Fecha de ingreso institucional</label>
                          <input
                            name="fechaIngreso"
                            type="date"
                            defaultValue={editingStaff?.fechaIngreso || ""}
                            className="p-3 bg-slate-50 rounded-xl border-none w-full font-bold text-sm"
                          />
                        </div>

                        <div>
                          <label className="text-[9px] font-black text-rose-600 uppercase ml-2 mb-1">Fecha de egreso institucional</label>
                          <input
                            name="fechaEgreso"
                            type="date"
                            defaultValue={editingStaff?.fechaEgreso || ""}
                            className="p-3 bg-rose-50 rounded-xl border border-rose-100 w-full font-bold text-sm"
                          />
                          <p className="mt-1 px-2 text-[9px] text-slate-400">Dejar vacía si continúa trabajando en la institución.</p>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-[9px] font-black text-slate-400 uppercase ml-2 mb-1">Años Anti. Reconocida</label>
                            <input name="antiguedadAnios" type="number" min="0" defaultValue={editingStaff?.antiguedadAnios || ""} className="p-3 bg-slate-50 rounded-xl border-none w-full font-bold text-sm text-center"/>
                          </div>
                          <div>
                            <label className="text-[9px] font-black text-slate-400 uppercase ml-2 mb-1">Meses Anti. Reconocida</label>
                            <input name="antiguedadMeses" type="number" min="0" max="11" defaultValue={editingStaff?.antiguedadMeses || ""} className="p-3 bg-slate-50 rounded-xl border-none w-full font-bold text-sm text-center"/>
                          </div>
                        </div>

                        <div className="sm:col-span-2 bg-violet-50 border border-violet-100 rounded-xl px-3 py-2">
                          <p className="text-[9px] font-bold text-violet-700">
                            La antigüedad se calcula automáticamente a partir de la fecha de inicio y, cuando corresponda, suma la antigüedad reconocida.
                          </p>
                        </div>

                        <input
                          name="antiguedadFechaRef"
                          type="hidden"
                          defaultValue={editingStaff?.antiguedadFechaRef || editingStaff?.fechaIngreso || new Date().toISOString().split('T')[0]}
                        />
                      </div>
                    </details>
                  </>
                ) : (
                  <>
                    {/* ============== CENTRO DE DÍA / CONSULTORIO ============== */}
                    <details open className="group bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                      <summary className="list-none p-4 flex justify-between items-center cursor-pointer hover:bg-slate-50 transition border-l-4 border-emerald-500">
                        <span className="text-[11px] font-black text-emerald-600 uppercase flex items-center gap-2">
                          <Briefcase size={14}/>
                          {isDayCenter ? 'Información laboral' : 'Información profesional'}
                        </span>
                        <ChevronDown size={16} className="group-open:rotate-180 transition-transform text-slate-400" />
                      </summary>

                      <div className="p-4 pt-0 space-y-4">
                        <div>
                          <label className="text-[8px] font-black text-slate-400 uppercase ml-2 mb-1">
                            Rol / Función
                          </label>
                          <select
                            name="role"
                            defaultValue={editingStaff?.role || editingStaff?.cargo1_role || ""}
                            required
                            className="p-3 bg-slate-50 rounded-xl border-none font-bold text-sm w-full"
                          >
                            <option value="">Seleccionar rol / función...</option>
                            {roleOptions.map(r => (
                              <option key={r} value={r}>{r}</option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="text-[8px] font-black text-slate-400 uppercase ml-2 mb-2">
                            Días de asistencia / trabajo
                          </label>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            {(institutionConfig?.staffWeekdays || []).map(day => {
                              const checkedDays = getStaffWorkDays(editingStaff);
                              return (
                                <label key={day} className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer hover:bg-violet-50 hover:border-violet-200">
                                  <input
                                    type="checkbox"
                                    name="workDays"
                                    value={day}
                                    defaultChecked={checkedDays.includes(day)}
                                    className="w-4 h-4 accent-violet-600"
                                  />
                                  <span className="text-[10px] font-bold text-slate-600">{day}</span>
                                </label>
                              );
                            })}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="text-[8px] font-black text-slate-400 uppercase ml-2 mb-1">
                              Horas semanales
                            </label>
                            <input
                              name="weeklyHours"
                              type="number"
                              min="0"
                              step="0.5"
                              required
                              defaultValue={editingStaff?.weeklyHours || editingStaff?.horasSemanales || ""}
                              placeholder="Ej. 20"
                              className="p-3 bg-slate-50 rounded-xl border-none w-full font-bold text-sm"
                            />
                          </div>

                          <div>
                            <label className="text-[8px] font-black text-slate-400 uppercase ml-2 mb-1">
                              Fecha de inicio de actividades
                            </label>
                            <input
                              name="fechaInicioActividades"
                              type="date"
                              required
                              defaultValue={editingStaff?.fechaInicioActividades || editingStaff?.fechaIngreso || ""}
                              className="p-3 bg-slate-50 rounded-xl border-none w-full font-bold text-sm"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="text-[8px] font-black text-rose-600 uppercase ml-2 mb-1">Fecha de egreso institucional</label>
                          <input
                            name="fechaEgreso"
                            type="date"
                            defaultValue={editingStaff?.fechaEgreso || ""}
                            className="p-3 bg-rose-50 border border-rose-100 rounded-xl w-full font-bold text-sm"
                          />
                          <p className="mt-1 px-2 text-[9px] text-slate-400">Dejar vacía si continúa trabajando en la institución.</p>
                        </div>

                        <div className="bg-violet-50 border border-violet-100 rounded-xl px-3 py-3">
                          <p className="text-[9px] font-black uppercase text-violet-700">
                            Antigüedad en el instituto
                          </p>
                          <p className="text-[11px] text-violet-600 font-semibold mt-1">
                            Se calcula automáticamente tomando como referencia la fecha de inicio de actividades.
                          </p>
                        </div>

                        {/* Compatibilidad con registros históricos. Estos campos no se muestran,
                            pero no se pierden al editar personal no escolar. */}
                        <input
                          name="fechaIngreso"
                          type="hidden"
                          defaultValue={editingStaff?.fechaIngreso || ""}
                        />
                        <input
                          name="antiguedadAnios"
                          type="hidden"
                          defaultValue={editingStaff?.antiguedadAnios || ""}
                        />
                        <input
                          name="antiguedadMeses"
                          type="hidden"
                          defaultValue={editingStaff?.antiguedadMeses || ""}
                        />
                        <input
                          name="antiguedadFechaRef"
                          type="hidden"
                          defaultValue={editingStaff?.antiguedadFechaRef || editingStaff?.fechaInicioActividades || editingStaff?.fechaIngreso || ""}
                        />
                      </div>
                    </details>
                  </>
                )}

                <div className="h-4"></div>
              </form>

              {/* BOTONERA DE FORMULARIO DE LEGAJO */}
              <div className="p-4 bg-white border-t space-y-3 shrink-0">
                <div className="flex flex-col sm:flex-row gap-2">
                  <button type="button" onClick={() => setShowStaffForm(false)} className="order-2 sm:order-1 flex-1 py-3 text-slate-500 font-bold uppercase text-[10px] tracking-widest" title="Cancelar y cerrar sin guardar">
                    Cancelar
                  </button>
                  <button 
                    type="submit" 
                    form="staffForm" 
                    disabled={processing}
                    className="order-1 sm:order-2 flex-[2] py-4 bg-violet-600 text-white rounded-2xl font-black uppercase tracking-widest text-xs shadow-lg shadow-violet-200 hover:bg-violet-700 transition active:scale-95 flex justify-center items-center gap-2" title="Guardar los datos de la persona"
                  >
                    {processing ? <RefreshCw className="animate-spin" size={16}/> : 'Guardar Cambios'}
                  </button>
                </div>
                 
                {editingStaff && (
                  <button 
                    type="button" 
                    title="Eliminar el legajo de Personal; la cuenta de CENTRA no se elimina"
                    onClick={async () => {
                      if (!confirm("¿Eliminar definitivamente este registro de Personal? La cuenta de CENTRA no se eliminará; solamente quedará desvinculada.")) return;
                      try {
                        const linkedUserId = getLinkedUserId(editingStaff);

                        await deleteDoc(
                          doc(db, 'artifacts', appId, 'public', 'data', 'staff_records', editingStaff.id)
                        );
                        await deleteDoc(
                          doc(db, 'artifacts', appId, 'public', 'data', COLLECTIONS.PEOPLE, editingStaff.id)
                        ).catch(() => {});
                        await deleteDoc(
                          doc(db, 'artifacts', appId, 'public', 'data', COLLECTIONS.STAFF_PROFILES, editingStaff.id)
                        ).catch(() => {});

                        if (linkedUserId) {
                          await updateDoc(
                            doc(db, 'artifacts', appId, 'public', 'data', 'users', linkedUserId),
                            { legajoId: deleteField() }
                          );
                        }

                        setShowStaffForm(false);
                        setViewingStaff(null);
                      } catch (error) {
                        alert('No se pudo eliminar el registro: ' + error.message);
                      }
                    }} 
                    className="w-full py-2 text-red-400 font-bold text-[9px] uppercase hover:text-red-500 transition tracking-tighter"
                  >
                    Eliminar Personal del Sistema
                  </button>
                )}
              </div>
            </div> 
          </div>
        )}

        {/* MODAL CONFIGURACIÓN IMPRESIÓN GENERAL */}
        {showPrintOptions && (
            <div className="fixed inset-0 bg-black/60 z-[300] flex items-center justify-center p-4 backdrop-blur-sm">
                <div className="bg-white rounded-[40px] w-full max-w-sm p-8 shadow-2xl animate-in zoom-in-95">
                    <h3 className="text-xl font-black text-violet-900 uppercase italic mb-4 text-center">¿Qué info imprimir?</h3>
                    <div className="grid grid-cols-1 gap-2 mb-6">
                        {Object.keys(printColumns).map(col => (
                            <label key={col} className="flex items-center justify-between p-3 bg-gray-50 rounded-2xl cursor-pointer hover:bg-violet-50 transition border border-transparent hover:border-violet-200">
                                <span className="text-[10px] font-black text-gray-600 uppercase">
                                    {col === 'alta' ? 'Fecha Ingreso' : col.replace('cargo', 'Cargo ')}
                                </span>
                                <input 
                                    type="checkbox" 
                                    checked={printColumns[col]} 
                                    onChange={() => setPrintColumns({...printColumns, [col]: !printColumns[col]})}
                                    className="w-5 h-5 accent-violet-600"
                                />
                            </label>
                        ))}
                    </div>
                    <div className="flex gap-2">
                        <button onClick={() => setShowPrintOptions(false)} className="flex-1 py-3 text-gray-400 font-bold uppercase text-[10px]" title="Cerrar sin imprimir la planilla">Cancelar</button>
                        <button 
                            onClick={() => { imprimirPlanillaGeneral(filteredStaff); setShowPrintOptions(false); }} 
                            className="flex-[2] py-4 bg-violet-600 text-white rounded-2xl font-black uppercase text-xs shadow-lg hover:bg-violet-700 transition" title="Generar e imprimir la planilla con las columnas seleccionadas"
                        >
                            Generar Planilla
                        </button>
                    </div>
                </div>
            </div>
        )}

        {/* MODAL REGISTRO DE FALTAS */}
        {showAbsenceForm && (
            <div className="fixed inset-0 bg-black/70 z-[200] flex items-center justify-center p-2 sm:p-4 backdrop-blur-md animate-in fade-in">
                <div className="bg-slate-50 rounded-[30px] w-full max-w-4xl shadow-2xl max-h-[95vh] flex flex-col border border-white/20 overflow-hidden">
                    
                    <div className="bg-orange-600 p-5 text-white flex justify-between items-center shrink-0">
                        <div>
                            <h3 className="text-lg font-black uppercase italic tracking-tighter flex items-center gap-2">
                                <UserCheck size={20}/> Registro Rápido de Inasistencias
                            </h3>
                            <p className="text-[10px] opacity-80 font-bold uppercase mt-1">Carga de ausentismo por artículo</p>
                        </div>
                        <button onClick={() => { setShowAbsenceForm(false); setSelectedStaffForAbsence(null); }} className="bg-white/20 p-2 rounded-full hover:bg-white/30 transition" title="Cerrar el registro de inasistencias">
                            <X size={20} />
                        </button>
                    </div>

                    <div className="flex flex-col md:flex-row flex-1 overflow-hidden">
                        
                        {/* COLUMNA IZQUIERDA: SELECCIÓN */}
                        <div className="w-full md:w-1/2 bg-white border-r border-slate-200 flex flex-col overflow-hidden">
                            <div className="p-3 bg-slate-100 border-b border-slate-200 shrink-0">
                                <p className="text-[10px] font-black text-slate-500 uppercase tracking-widest">1. Seleccionar Personal</p>
                            </div>
                            <div className="overflow-y-auto p-4 space-y-4 custom-scrollbar">
                                {roleOptions.map(rol => {
                                    const staffEnRol = staffList.filter(s => getNormRole(s.cargo1_role || s.role) === rol);
                                    if (staffEnRol.length === 0) return null;
                                    return (
                                        <div key={rol} className="space-y-2">
                                            <h4 className="text-[10px] font-black text-orange-600 uppercase border-b border-orange-100 pb-1">{rol}</h4>
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                {staffEnRol.map(s => (
                                                    <button 
                                                        key={s.id}
                                                        onClick={() => setSelectedStaffForAbsence(s)}
                                                        className={`p-2 rounded-xl text-left border transition-all flex items-center gap-2 ${selectedStaffForAbsence?.id === s.id ? 'bg-orange-100 border-orange-400 shadow-sm' : 'bg-slate-50 border-slate-200 hover:border-orange-300'}`} title={`Seleccionar a ${s.firstName || ''} ${s.lastName || ''} para registrar una inasistencia`}
                                                    >
                                                        <div className="w-6 h-6 rounded-full bg-orange-200 text-orange-700 flex items-center justify-center text-[10px] font-black shrink-0">
                                                            {s.firstName?.[0]}
                                                        </div>
                                                        <span className="text-[10px] font-bold text-slate-700 truncate uppercase">
                                                            {s.lastName}, {s.firstName}
                                                        </span>
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        {/* COLUMNA DERECHA: DATOS DE FALTA */}
                        <div className="w-full md:w-1/2 p-4 sm:p-6 overflow-y-auto space-y-4">
                            {selectedStaffForAbsence && (
                                <div className="bg-orange-100 p-3 rounded-2xl border border-orange-200 flex items-center gap-3">
                                    <User size={20} className="text-orange-600"/>
                                    <div className="min-w-0 flex-1">
                                        <p className="text-[9px] font-black text-orange-500 uppercase">Cargando falta para:</p>
                                        <p className="text-xs font-black text-orange-900 uppercase truncate">{selectedStaffForAbsence.lastName}, {selectedStaffForAbsence.firstName}</p>
                                    </div>
                                </div>
                            )}

                            <div className="flex items-center justify-between bg-white p-3 rounded-xl border border-slate-200">
                                <span className="text-[10px] font-black text-slate-600 uppercase">¿Es una licencia por varios días?</span>
                                <button 
                                    type="button"
                                    onClick={() => { setIsRange(!isRange); setAbsenceEndDate(''); }}
                                    className={`text-[9px] font-black px-3 py-1.5 rounded-lg uppercase tracking-wider transition ${isRange ? 'bg-orange-600 text-white' : 'bg-slate-100 text-slate-500'}`} title="Activar o desactivar el registro de un período de inasistencia"
                                >
                                    {isRange ? 'Por Período 📅' : 'Un Solo Día ⏱️'}
                                </button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="text-[9px] font-black text-slate-400 uppercase ml-1 mb-1 block">
                                        {isRange ? 'Fecha Inicio' : 'Fecha de Ausencia'}
                                    </label>
                                    <input 
                                        type="date" 
                                        value={absenceDate} 
                                        onChange={(e) => setAbsenceDate(e.target.value)}
                                        className="w-full p-2.5 bg-white border border-slate-200 rounded-xl font-bold text-xs outline-none focus:ring-2 focus:ring-orange-200"
                                    />
                                </div>
                                {isRange && (
                                    <div className="animate-in slide-in-from-top-2 duration-200">
                                        <label className="text-[9px] font-black text-slate-400 uppercase ml-1 mb-1 block">Fecha Fin (Licencia)</label>
                                        <input 
                                            type="date" 
                                            value={absenceEndDate} 
                                            onChange={(e) => setAbsenceEndDate(e.target.value)}
                                            className="w-full p-2.5 bg-white border border-slate-200 rounded-xl font-bold text-xs outline-none focus:ring-2 focus:ring-orange-200"
                                        />
                                    </div>
                                )}
                            </div>

                            {selectedStaffForAbsence && (
                                <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2">
                                    <label className="text-[9px] font-black text-slate-500 uppercase block">
                                        📍 ¿A qué turno corresponde la falta?
                                    </label>
                                    <div className="grid grid-cols-3 gap-1.5">
                                        {['Mañana', 'Tarde', 'Ambos'].map(t => {
                                            const tieneC1EnTurno = selectedStaffForAbsence.cargo1_turn === t;
                                            const tieneC2EnTurno = selectedStaffForAbsence.cargo2_turn === t;
                                            const esSugerido = tieneC1EnTurno || tieneC2EnTurno;

                                            return (
                                                <button
                                                    key={t}
                                                    type="button"
                                                    onClick={() => setAbsenceTurn(t)}
                                                    className={`p-2 rounded-xl border font-black text-[9px] uppercase tracking-wider flex flex-col items-center justify-center transition-all ${absenceTurn === t ? 'bg-slate-800 text-white border-slate-900' : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'}`} title={`Seleccionar turno: ${t}`}
                                                >
                                                    <span>{t}</span>
                                                    {esSugerido && <span className="text-[6px] text-orange-500 font-bold block mt-0.5">Asignado</span>}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            <div>
                                <label className="text-[9px] font-black text-slate-500 uppercase ml-1 mb-1.5 flex items-center justify-between">
                                    <span>Artículo / Código</span>
                                </label>
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                                    {Object.entries(CODIGOS_FALTAS).map(([codigo, descripcion]) => (
                                        <button
                                            type="button"
                                            key={codigo}
                                            onClick={() => setAbsenceCode(codigo)}
                                            title={descripcion}
                                            className={`group relative p-2.5 rounded-xl border transition-all flex flex-col items-center justify-center ${absenceCode === codigo ? 'bg-orange-500 border-orange-600 text-white shadow-sm' : 'bg-white border-slate-200 text-slate-600 hover:bg-orange-50'}`}
                                        >
                                            <span className="font-black text-xs uppercase">{codigo}</span>
                                            <span className="text-[7px] text-center opacity-60 truncate w-full max-w-[90px]">{descripcion}</span>
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div>
                                <label className="text-[9px] font-black text-slate-500 uppercase ml-1 mb-1 block">Observaciones / Notas (Opcional)</label>
                                <textarea
                                    value={absenceNotes}
                                    onChange={(e) => setAbsenceNotes(e.target.value)}
                                    placeholder="Ej: Presentó certificado médico digital, número de trámite..."
                                    rows={2}
                                    className="w-full p-2.5 bg-white border border-slate-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-orange-200 resize-none"
                                />
                            </div>

                            <div className="pt-2">
                                <button 
                                    type="button"
                                    onClick={handleSaveAbsence}
                                    disabled={processing || !absenceCode}
                                    className={`w-full py-3.5 rounded-xl font-black uppercase tracking-widest text-xs shadow-md transition active:scale-95 flex justify-center items-center gap-2 ${absenceCode && !processing ? 'bg-orange-600 text-white hover:bg-orange-700' : 'bg-slate-200 text-slate-400 cursor-not-allowed'}`} title="Guardar la inasistencia seleccionada"
                                >
                                    {processing ? <RefreshCw className="animate-spin" size={14}/> : (
                                        <>
                                            <CheckCircle size={16}/>
                                            {absenceCode ? `Registrar Ausentismo` : 'Seleccione un Código'}
                                        </>
                                    )}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        )}

        {/* MODAL RESUMEN MENSUAL DE FALTAS */}
        {showAbsencesSummary && (
            <div className="fixed inset-0 bg-black/70 z-[250] flex items-center justify-center p-2 sm:p-4 backdrop-blur-md animate-in fade-in">
                <div className="bg-slate-50 rounded-[30px] w-full max-w-4xl shadow-2xl max-h-[95vh] flex flex-col border border-white/20 overflow-hidden">
                    
                    <div className="bg-violet-700 p-5 text-white flex justify-between items-center shrink-0">
                        <div className="flex items-center gap-3">
                            <div className="bg-white/20 p-2 rounded-xl">
                                <PieChart size={24} />
                            </div>
                            <div>
                                <h3 className="text-lg font-black uppercase italic tracking-tighter">
                                    Planilla de Ausentismo
                                </h3>
                                <p className="text-[10px] opacity-80 font-bold uppercase mt-1">Conteo y discriminación por artículo</p>
                            </div>
                        </div>
                        <button onClick={() => setShowAbsencesSummary(false)} className="bg-white/20 p-2 rounded-full hover:bg-white/30 transition" title="Cerrar el resumen mensual">
                            <X size={20} />
                        </button>
                    </div>

                    <div className="p-4 bg-white border-b border-slate-200 shrink-0 flex flex-col sm:flex-row justify-between items-center gap-4">
                        <div className="flex items-center gap-2">
                            <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Período:</label>
                            <input 
                                type="month" 
                                value={summaryMonth}
                                onChange={(e) => setSummaryMonth(e.target.value)}
                                className="p-2 bg-violet-50 text-violet-800 border border-violet-200 rounded-xl font-bold text-sm outline-none focus:ring-2 ring-violet-300"
                            />
                        </div>

                        <button 
                            onClick={imprimirResumenMensual}
                            className="px-4 py-2 bg-white border-2 border-slate-200 text-slate-600 rounded-xl font-black uppercase text-[10px] tracking-widest hover:border-violet-400 hover:text-violet-600 transition flex items-center gap-2" title="Imprimir el resumen mensual de inasistencias"
                        >
                            <Printer size={16}/> Imprimir Resumen
                        </button>
                    </div>

                    <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-50 custom-scrollbar">
                        {sortedStaffStats.length === 0 ? (
                            <div className="h-full flex flex-col items-center justify-center text-center opacity-50">
                                <UserCheck size={60} className="text-slate-300 mb-4"/>
                                <p className="text-lg font-black text-slate-500 uppercase tracking-widest">Sin inasistencias</p>
                                <p className="text-xs font-bold text-slate-400">No hay registros de faltas para el mes seleccionado.</p>
                            </div>
                        ) : (
                            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="bg-slate-100 border-b border-slate-200">
                                            <th className="p-3 text-[10px] font-black text-slate-500 uppercase tracking-widest">Personal</th>
                                            <th className="p-3 text-[10px] font-black text-slate-500 uppercase tracking-widest text-center">Días</th>
                                            <th className="p-3 text-[10px] font-black text-slate-500 uppercase tracking-widest">Desglose de Artículos</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {sortedStaffStats.map((s, idx) => (
                                            <tr key={idx} className="hover:bg-violet-50/50 transition">
                                                <td className="p-3">
                                                    <p className="font-black text-slate-800 text-sm uppercase">{s.name}</p>
                                                    <p className="text-[10px] font-bold text-slate-400 uppercase">{s.role}</p>
                                                </td>
                                                <td className="p-3 text-center">
                                                    <span className="bg-orange-100 text-orange-700 font-black text-sm px-3 py-1 rounded-xl">
                                                        {s.total}
                                                    </span>
                                                </td>
                                                <td className="p-3">
                                                    <div className="flex flex-wrap gap-1">
                                                        {Object.entries(s.codes).map(([code, count]) => (
                                                            <span key={code} className="bg-white border border-slate-200 text-slate-600 text-[9px] font-black px-2 py-1 rounded-lg uppercase shadow-sm">
                                                                {code}: <span className="text-violet-600 ml-1">{count}</span>
                                                            </span>
                                                        ))}
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        )}

        {showBulkImport && (
            <div className="fixed inset-0 z-[100] bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6">
                <div className="w-full max-w-2xl max-h-[92vh] overflow-hidden bg-white rounded-[2rem] shadow-2xl border border-violet-100 flex flex-col">
                    <div className="px-5 sm:px-7 py-5 bg-gradient-to-r from-violet-700 to-indigo-600 text-white flex items-start justify-between gap-4">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-[0.22em] text-violet-200">Personal · Herramientas</p>
                            <h2 className="text-xl sm:text-2xl font-black mt-1">Carga masiva de personal y usuarios</h2>
                            <p className="text-xs sm:text-sm text-violet-100 mt-1">Completá la planilla una sola vez y cargá todos los registros juntos.</p>
                        </div>
                        <button type="button" onClick={() => setShowBulkImport(false)} className="shrink-0 p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/15 transition" title="Cerrar la ventana de carga masiva" aria-label="Cerrar">
                            <X size={20}/>
                        </button>
                    </div>

                    <div className="overflow-y-auto p-5 sm:p-7 space-y-5">
                        <section className="rounded-2xl border border-violet-100 bg-violet-50/70 p-4 sm:p-5">
                            <div className="flex items-center gap-2 mb-3">
                                <HelpCircle size={18} className="text-violet-700"/>
                                <h3 className="font-black text-violet-950 text-sm uppercase tracking-wide">Antes de empezar</h3>
                            </div>
                            <ol className="space-y-2.5 text-xs sm:text-sm text-slate-700 list-decimal pl-5">
                                <li>Descargá la plantilla de Excel y completá la hoja “Personal”. Conservá la primera fila con los nombres de las columnas.</li>
                                <li>Completá una fila por persona. No cambies, borres ni reordenes los encabezados.</li>
                                <li>El <b>DNI es obligatorio</b> y se utiliza para detectar duplicados. Si ya existe, esa fila se omite y no se modifica el registro anterior.</li>
                                <li>Las fechas se pueden completar como <b>DD/MM/AAAA</b>. En <b>DIAS_TRABAJO</b>, separá los días con una barra vertical: <b>Lunes|Martes|Miércoles</b>.</li>
                                <li>En <b>CREAR_USUARIO</b> indicá <b>NO</b> para cargar solamente el legajo, o <b>SI</b> para crear también el acceso a CENTRA.</li>
                                <li>Si creás un usuario, completá un correo válido. CENTRA enviará un correo para que la persona establezca su contraseña. <b>No incluyas contraseñas en la planilla.</b></li>
                                <li>Guardá el archivo como <b>Libro de Excel (.xlsx)</b> y subilo en el espacio de abajo. No necesitás convertirlo a CSV.</li>
                            </ol>
                            <div className="mt-4 rounded-xl bg-white border border-violet-100 p-3 text-xs text-slate-600">
                                <b className="text-violet-800">¿Qué se carga?</b>
                                <p className="mt-1">Los datos se incorporan a Personal y se sincronizan con los registros internos de CENTRA. Si elegís crear un usuario, también se vincula con su legajo.</p>
                            </div>
                        </section>

                        <section className="grid sm:grid-cols-2 gap-3">
                            <div className="rounded-2xl border border-blue-100 bg-blue-50/60 p-4">
                                <div className="flex items-center gap-2 text-blue-800 mb-2">
                                    <Download size={18}/>
                                    <h3 className="font-black text-sm">1. Descargar plantilla</h3>
                                </div>
                                <p className="text-xs text-slate-600 mb-3">Usá este archivo como base para completar los datos.</p>
                                <button type="button" onClick={downloadStaffTemplate} className="w-full px-4 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-black uppercase tracking-wide hover:bg-blue-700 transition flex items-center justify-center gap-2" title="Descargar la plantilla de Excel con las columnas y las instrucciones">
                                    <Download size={16}/> Descargar plantilla Excel
                                </button>
                            </div>

                            <div className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4">
                                <div className="flex items-center gap-2 text-emerald-800 mb-2">
                                    <UploadCloud size={18}/>
                                    <h3 className="font-black text-sm">2. Subir planilla completa</h3>
                                </div>
                                <p className="text-xs text-slate-600 mb-3">Cuando termines de completar el archivo, seleccioná el Excel para iniciar la importación.</p>
                                <label className={`w-full px-4 py-2.5 rounded-xl ${processing ? 'bg-slate-300 cursor-wait' : 'bg-emerald-600 hover:bg-emerald-700 cursor-pointer'} text-white text-xs font-black uppercase tracking-wide transition flex items-center justify-center gap-2`}>
                                    {processing ? <><RefreshCw size={16} className="animate-spin"/> Procesando archivo...</> : <><UploadCloud size={16}/> Seleccionar archivo Excel</>}
                                    <input type="file" accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" className="hidden" onChange={handleImportStaff} disabled={processing}/>
                                </label>
                            </div>
                        </section>

                        <p className="text-[11px] text-slate-400 text-center">La importación te mostrará un resumen para confirmar antes de guardar los registros.</p>
                    </div>
                    <div className="px-5 sm:px-7 py-4 border-t border-slate-100 bg-white flex justify-end">
                        <button type="button" onClick={() => setShowBulkImport(false)} className="px-5 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50 transition" title="Cerrar sin iniciar una nueva importación">Cerrar</button>
                    </div>
                </div>
            </div>
        )}
        </>}

    </div>
  );
}
