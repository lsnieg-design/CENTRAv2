import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch
} from 'firebase/firestore';
import {
  CalendarDays,
  Clock3,
  FileText,
  Loader2,
  Printer,
  Save,
  Search,
  Users,
  X
} from 'lucide-react';
import { normalizeAppConfig } from '../config';
import { COLLECTIONS } from '../data/collections';
import { useStudents } from '../data/hooks';

const BASE = (db, appId, collectionName) =>
  collection(db, 'artifacts', appId, 'public', 'data', collectionName);

const DOC = (db, appId, collectionName, id) =>
  doc(db, 'artifacts', appId, 'public', 'data', collectionName, id);

const todayISO = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const normalizeText = value =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const getStudentName = student =>
  student?.fullName ||
  [student?.lastName, student?.firstName].filter(Boolean).join(', ') ||
  student?.firstName ||
  'Sin nombre';

const getPlacements = assignment => {
  if (Array.isArray(assignment?.placements) && assignment.placements.length) {
    return assignment.placements
      .filter(item => item?.groupId)
      .map(item => ({ groupId: item.groupId, turnId: item.turnId || '' }));
  }

  if (!assignment?.groupId) return [];
  const turnIds = Array.isArray(assignment.turnIds) ? assignment.turnIds : [];
  return turnIds.length
    ? turnIds.map(turnId => ({ groupId: assignment.groupId, turnId }))
    : [{ groupId: assignment.groupId, turnId: '' }];
};

const getGroupTurnIds = group => {
  if (Array.isArray(group?.turnIds)) return group.turnIds.filter(Boolean);
  return group?.turnId ? [group.turnId] : [];
};

const formatDate = value => {
  if (!value) return '';
  const [year, month, day] = String(value).split('-');
  if (!year || !month || !day) return value;
  return `${day}/${month}/${year}`;
};

const escapeHtml = value =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');

const getStatusLabel = (settings, statusId) =>
  settings.statuses?.find(item => item.id === statusId)?.label || statusId;

const getStatusShort = (settings, statusId) =>
  settings.statuses?.find(item => item.id === statusId)?.shortLabel ||
  ({ present: 'P', absent: 'A', late: 'T', justified: 'J' }[statusId] || '-');

export function AttendanceView({ user, db, appId, appConfig }) {
  const config = useMemo(() => normalizeAppConfig(appConfig || {}), [appConfig]);
  const attendanceSettings = config.attendanceSettings || {};
  const configuredAttendanceMode = ['daily', 'group', 'both'].includes(attendanceSettings.mode) ? attendanceSettings.mode : 'group';
  const { students, loading: loadingStudents, error: studentsError } = useStudents(db, appId, {
    activeOnly: false
  });

  const [groups, setGroups] = useState([]);
  const [loadingGroups, setLoadingGroups] = useState(true);
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [activeAttendanceMode, setActiveAttendanceMode] = useState(configuredAttendanceMode === 'daily' ? 'daily' : 'group');
  const [selectedTurnId, setSelectedTurnId] = useState('');
  const [selectedDate, setSelectedDate] = useState(todayISO());
  const [rows, setRows] = useState([]);
  const [generalObservation, setGeneralObservation] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [loadingSession, setLoadingSession] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [activeSection, setActiveSection] = useState('register');
  const [reportMonth, setReportMonth] = useState(todayISO().slice(0, 7));
  const [reportLoading, setReportLoading] = useState(false);
  const [reportSessions, setReportSessions] = useState([]);
  const [reportRecords, setReportRecords] = useState([]);
  const [selectedReportStudentId, setSelectedReportStudentId] = useState('');

  const turnOptions = useMemo(() => {
    const configured = Array.isArray(config.turns) ? config.turns : [];
    return configured.map((turn, index) =>
      typeof turn === 'string'
        ? { id: `turno_${index + 1}`, name: turn }
        : { id: turn?.id || `turno_${index + 1}`, name: turn?.name || turn?.label || `Turno ${index + 1}` }
    );
  }, [config.turns]);

  useEffect(() => {
    if (!db || !appId) {
      setGroups([]);
      setLoadingGroups(false);
      return undefined;
    }

    setLoadingGroups(true);
    const unsubscribe = onSnapshot(
      BASE(db, appId, COLLECTIONS.GROUPS),
      snapshot => {
        setGroups(
          snapshot.docs
            .map(item => ({ id: item.id, ...item.data() }))
            .filter(group => group.active !== false)
            .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'es-AR'))
        );
        setLoadingGroups(false);
      },
      error => {
        console.error('AttendanceView groups error:', error);
        setLoadingGroups(false);
        setMessage('No se pudieron cargar los grupos. Revisá la conexión o los permisos.');
      }
    );

    return () => unsubscribe();
  }, [db, appId]);

  const selectedGroup = useMemo(
    () => groups.find(group => group.id === selectedGroupId) || null,
    [groups, selectedGroupId]
  );

  const groupTurnIds = useMemo(() => getGroupTurnIds(selectedGroup), [selectedGroup]);
  const availableTurns = useMemo(() => {
    if (!groupTurnIds.length) return [{ id: '', name: 'Sin turno' }];
    return groupTurnIds.map(id => {
      const option = turnOptions.find(item => item.id === id || normalizeText(item.name) === normalizeText(id));
      return { id, name: option?.name || id };
    });
  }, [groupTurnIds, turnOptions]);

  useEffect(() => {
    if (!groups.length) return;
    if (!selectedGroupId || !groups.some(group => group.id === selectedGroupId)) {
      setSelectedGroupId(groups[0].id);
    }
  }, [groups, selectedGroupId]);

  useEffect(() => {
    if (!selectedGroup) {
      setSelectedTurnId('');
      return;
    }
    if (!availableTurns.some(turn => turn.id === selectedTurnId)) {
      setSelectedTurnId(availableTurns[0]?.id || '');
    }
  }, [selectedGroup, availableTurns, selectedTurnId]);

  useEffect(() => {
    if (configuredAttendanceMode === 'daily') setActiveAttendanceMode('daily');
    else if (configuredAttendanceMode === 'group') setActiveAttendanceMode('group');
    else if (!['daily', 'group'].includes(activeAttendanceMode)) setActiveAttendanceMode('group');
  }, [configuredAttendanceMode, activeAttendanceMode]);

  const effectiveGroupId = activeAttendanceMode === 'daily' ? '' : selectedGroupId;
  const effectiveTurns = activeAttendanceMode === 'daily' ? [{ id: '', name: 'Día completo' }] : availableTurns;

  const assignedStudents = useMemo(() => {
    if (activeAttendanceMode === 'daily') {
      return students
        .filter(student => student.active !== false && student.isActive !== false)
        .sort((a, b) => getStudentName(a).localeCompare(getStudentName(b), 'es-AR'));
    }
    if (!selectedGroupId) return [];
    return students
      .filter(student => student.active !== false && student.isActive !== false)
      .filter(student => {
        const assignments = Array.isArray(student.groupAssignments) ? student.groupAssignments : [];
        return assignments.some(assignment => {
          if (assignment.status !== 'active' || assignment.validTo) return false;
          return getPlacements(assignment).some(placement => {
            if (placement.groupId !== selectedGroupId) return false;
            if (placement.turnId) return placement.turnId === selectedTurnId;
            return groupTurnIds.length <= 1;
          });
        });
      })
      .sort((a, b) => getStudentName(a).localeCompare(getStudentName(b), 'es-AR'));
  }, [students, activeAttendanceMode, selectedGroupId, selectedTurnId, groupTurnIds]);

  useEffect(() => {
    if (!db || !appId || (activeAttendanceMode === 'group' && !selectedGroupId) || !selectedDate || !effectiveTurns.length) {
      setRows([]);
      setSessionId('');
      setGeneralObservation('');
      return undefined;
    }

    let cancelled = false;
    const load = async () => {
      setLoadingSession(true);
      setMessage('');
      try {
        const sessionsSnapshot = await getDocs(
          query(BASE(db, appId, COLLECTIONS.ATTENDANCE_SESSIONS), where('groupId', '==', effectiveGroupId))
        );
        const existing = sessionsSnapshot.docs
          .map(item => ({ id: item.id, ...item.data() }))
          .find(item => item.date === selectedDate && (item.turnId || '') === (activeAttendanceMode === 'daily' ? '' : selectedTurnId || '') && (item.attendanceMode || 'group') === activeAttendanceMode);

        let savedRecords = [];
        if (existing) {
          const recordsSnapshot = await getDocs(
            query(BASE(db, appId, COLLECTIONS.ATTENDANCE_RECORDS), where('sessionId', '==', existing.id))
          );
          savedRecords = recordsSnapshot.docs.map(item => ({ id: item.id, ...item.data() }));
        }
        if (cancelled) return;

        const savedByStudent = new Map(savedRecords.map(record => [record.studentId, record]));
        const nextRows = assignedStudents.map(student => {
          const studentId = student.personId || student.id;
          const saved = savedByStudent.get(studentId);
          savedByStudent.delete(studentId);
          return {
            studentId,
            studentName: saved?.studentName || getStudentName(student),
            studentSnapshot: saved?.studentSnapshot || {
              firstName: student.firstName || '',
              lastName: student.lastName || '',
              fullName: getStudentName(student),
              dni: student.dni || ''
            },
            status: saved?.status || 'present',
            arrivalTime: saved?.arrivalTime || '',
            observation: saved?.observation || ''
          };
        });

        // Conserva en pantalla los registros históricos de personas que ya no están
        // asignadas actualmente al grupo, sin modificar ni borrar esos registros.
        savedByStudent.forEach(saved => {
          nextRows.push({
            studentId: saved.studentId,
            studentName: saved.studentName || 'Persona sin nombre',
            studentSnapshot: saved.studentSnapshot || { fullName: saved.studentName || '' },
            status: saved.status || 'present',
            arrivalTime: saved.arrivalTime || '',
            observation: saved.observation || '',
            historicalOnly: true
          });
        });

        nextRows.sort((a, b) => a.studentName.localeCompare(b.studentName, 'es-AR'));
        setRows(nextRows);
        setSessionId(existing?.id || '');
        setGeneralObservation(existing?.generalObservation || '');
      } catch (error) {
        console.error('AttendanceView load session error:', error);
        if (!cancelled) setMessage('No se pudo consultar la asistencia de esa fecha.');
      } finally {
        if (!cancelled) setLoadingSession(false);
      }
    };

    load();
    return () => { cancelled = true; };
  }, [db, appId, effectiveGroupId, activeAttendanceMode, selectedGroupId, selectedTurnId, selectedDate, assignedStudents, effectiveTurns.length]);

  const visibleRows = useMemo(() => {
    const term = normalizeText(searchTerm);
    if (!term) return rows;
    return rows.filter(row => normalizeText(row.studentName).includes(term));
  }, [rows, searchTerm]);

  const statusOptions = useMemo(() => {
    const configured = Array.isArray(attendanceSettings.statuses) ? attendanceSettings.statuses : [];
    return configured.filter(status => {
      if (activeAttendanceMode === 'daily') return ['present', 'absent'].includes(status.id);
      return status.id !== 'justified' || attendanceSettings.allowJustifiedAbsence !== false;
    });
  }, [attendanceSettings, activeAttendanceMode]);

  const updateRow = (studentId, field, value) => {
    setRows(current => current.map(row => row.studentId === studentId ? { ...row, [field]: value } : row));
  };

  const markAllPresent = () => {
    setRows(current => current.map(row => ({ ...row, status: 'present', arrivalTime: '' })));
  };

  const markAllAbsent = () => {
    setRows(current => current.map(row => ({ ...row, status: 'absent', arrivalTime: '' })));
  };

  const handleSave = async () => {
    if (!db || !appId || (activeAttendanceMode === 'group' && !selectedGroup) || !selectedDate || !rows.length) {
      setMessage(activeAttendanceMode === 'daily' ? 'No hay personas activas para registrar.' : 'Seleccioná un grupo con personas asignadas antes de guardar.');
      return;
    }
    if (rows.some(row => !row.status)) {
      setMessage('Hay personas sin un estado de asistencia seleccionado.');
      return;
    }
    if (rows.some(row => row.status === 'late' && attendanceSettings.allowArrivalTime !== false && !row.arrivalTime)) {
      setMessage('Completá la hora de llegada de quienes figuran tarde.');
      return;
    }

    setSaving(true);
    setMessage('');
    try {
      const sessionData = {
        date: selectedDate,
        attendanceMode: activeAttendanceMode,
        groupId: activeAttendanceMode === 'daily' ? '' : selectedGroup.id,
        groupName: activeAttendanceMode === 'daily' ? 'Presentismo general' : (selectedGroup.name || ''),
        turnId: activeAttendanceMode === 'daily' ? '' : (selectedTurnId || ''),
        turnName: activeAttendanceMode === 'daily' ? 'Día completo' : (availableTurns.find(item => item.id === selectedTurnId)?.name || 'Sin turno'),
        generalObservation: attendanceSettings.allowGeneralObservations === false ? '' : generalObservation.trim(),
        studentCount: rows.length,
        updatedAt: serverTimestamp(),
        updatedBy: user?.id || user?.uid || null,
        updatedByName: user?.fullName || user?.firstName || user?.name || 'Usuario'
      };

      const isNewSession = !sessionId;
      const sessionRef = isNewSession
        ? doc(BASE(db, appId, COLLECTIONS.ATTENDANCE_SESSIONS))
        : DOC(db, appId, COLLECTIONS.ATTENDANCE_SESSIONS, sessionId);
      const targetSessionId = sessionRef.id;

      const existingSnapshot = await getDocs(
        query(BASE(db, appId, COLLECTIONS.ATTENDANCE_RECORDS), where('sessionId', '==', targetSessionId))
      );
      const existingByStudent = new Map(
        existingSnapshot.docs.map(item => [item.data().studentId, item.id])
      );
      const batch = writeBatch(db);
      batch.set(sessionRef, {
        ...sessionData,
        ...(isNewSession ? {
          createdAt: serverTimestamp(),
          createdBy: user?.id || user?.uid || null,
          createdByName: user?.fullName || user?.firstName || user?.name || 'Usuario'
        } : {})
      }, { merge: true });
      rows.forEach(row => {
        const recordData = {
          sessionId: targetSessionId,
          date: selectedDate,
          attendanceMode: activeAttendanceMode,
          groupId: activeAttendanceMode === 'daily' ? '' : selectedGroup.id,
          groupName: activeAttendanceMode === 'daily' ? 'Presentismo general' : (selectedGroup.name || ''),
          turnId: activeAttendanceMode === 'daily' ? '' : (selectedTurnId || ''),
          turnName: activeAttendanceMode === 'daily' ? 'Día completo' : (availableTurns.find(item => item.id === selectedTurnId)?.name || 'Sin turno'),
          studentId: row.studentId,
          studentName: row.studentName,
          studentSnapshot: row.studentSnapshot || { fullName: row.studentName },
          status: row.status,
          arrivalTime: row.status === 'late' && attendanceSettings.allowArrivalTime !== false ? row.arrivalTime || '' : '',
          observation: attendanceSettings.allowObservations === false ? '' : (row.observation || '').trim(),
          updatedAt: serverTimestamp()
        };
        const existingId = existingByStudent.get(row.studentId);
        const recordRef = existingId
          ? DOC(db, appId, COLLECTIONS.ATTENDANCE_RECORDS, existingId)
          : doc(BASE(db, appId, COLLECTIONS.ATTENDANCE_RECORDS));
        batch.set(recordRef, {
          ...recordData,
          ...(!existingId ? { createdAt: serverTimestamp() } : {})
        }, { merge: true });
      });
      await batch.commit();
      setSessionId(targetSessionId);
      setMessage('Asistencia guardada correctamente.');
    } catch (error) {
      console.error('AttendanceView save error:', error);
      setMessage(`No se pudo guardar la asistencia: ${error.message || 'Error desconocido'}`);
    } finally {
      setSaving(false);
    }
  };

  const loadMonthlyReport = async () => {
    if (!db || !appId || (activeAttendanceMode === 'group' && !selectedGroupId) || !reportMonth) return;
    setReportLoading(true);
    setMessage('');
    try {
      const [sessionsSnapshot, recordsSnapshot] = await Promise.all([
        getDocs(query(BASE(db, appId, COLLECTIONS.ATTENDANCE_SESSIONS), where('groupId', '==', effectiveGroupId))),
        getDocs(query(BASE(db, appId, COLLECTIONS.ATTENDANCE_RECORDS), where('groupId', '==', effectiveGroupId)))
      ]);
      const monthSessions = sessionsSnapshot.docs
        .map(item => ({ id: item.id, ...item.data() }))
        .filter(item => String(item.date || '').startsWith(reportMonth) && (item.turnId || '') === (activeAttendanceMode === 'daily' ? '' : selectedTurnId || '') && (item.attendanceMode || 'group') === activeAttendanceMode)
        .sort((a, b) => String(a.date).localeCompare(String(b.date)));
      const sessionIds = new Set(monthSessions.map(item => item.id));
      const monthRecords = recordsSnapshot.docs
        .map(item => ({ id: item.id, ...item.data() }))
        .filter(item => sessionIds.has(item.sessionId));
      setReportSessions(monthSessions);
      setReportRecords(monthRecords);
    } catch (error) {
      console.error('AttendanceView report error:', error);
      setMessage('No se pudo generar el informe mensual.');
    } finally {
      setReportLoading(false);
    }
  };

  useEffect(() => {
    if (activeSection === 'report') loadMonthlyReport();
    // La carga se dispara al entrar al informe y al cambiar grupo, turno o mes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSection, activeAttendanceMode, effectiveGroupId, selectedGroupId, selectedTurnId, reportMonth]);

  const reportDays = useMemo(() => reportSessions.map(session => session.date), [reportSessions]);
  const reportPeople = useMemo(() => {
    const map = new Map();
    reportRecords.forEach(record => {
      if (!record.studentId) return;
      if (!map.has(record.studentId)) {
        map.set(record.studentId, {
          studentId: record.studentId,
          studentName: record.studentName || record.studentSnapshot?.fullName || 'Persona sin nombre',
          statuses: {}
        });
      }
      map.get(record.studentId).statuses[record.date] = record.status;
    });
    return Array.from(map.values()).sort((a, b) => a.studentName.localeCompare(b.studentName, 'es-AR'));
  }, [reportRecords]);

  useEffect(() => {
    if (!reportPeople.length) {
      setSelectedReportStudentId('');
      return;
    }
    if (!reportPeople.some(person => person.studentId === selectedReportStudentId)) {
      setSelectedReportStudentId(reportPeople[0].studentId);
    }
  }, [reportPeople, selectedReportStudentId]);

  const selectedReportRecords = useMemo(
    () => reportRecords
      .filter(record => record.studentId === selectedReportStudentId)
      .sort((a, b) => String(a.date || '').localeCompare(String(b.date || ''))),
    [reportRecords, selectedReportStudentId]
  );

  const individualStats = useMemo(() => {
    const total = selectedReportRecords.length;
    const present = selectedReportRecords.filter(record => record.status === 'present').length;
    const late = selectedReportRecords.filter(record => record.status === 'late').length;
    const absent = selectedReportRecords.filter(record => record.status === 'absent').length;
    const justified = selectedReportRecords.filter(record => record.status === 'justified').length;
    const attended = present + late;
    return {
      total,
      present,
      late,
      absent,
      justified,
      percentage: total ? Math.round((attended / total) * 100) : 0
    };
  }, [selectedReportRecords]);

  const printIndividualReport = () => {
    const person = reportPeople.find(item => item.studentId === selectedReportStudentId);
    if (!person) return;
    const observationRows = selectedReportRecords
      .filter(record => record.observation)
      .map(record => `<tr><td>${escapeHtml(formatDate(record.date))}</td><td>${escapeHtml(getStatusLabel(attendanceSettings, record.status))}</td><td>${escapeHtml(record.observation)}</td></tr>`)
      .join('');
    const printWindow = window.open('', '_blank', 'width=900,height=850');
    if (!printWindow) {
      setMessage('El navegador bloqueó la ventana de impresión.');
      return;
    }
    const primary = config.primaryColor || '#6d28d9';
    const secondary = config.secondaryColor || '#f97316';
    const institution = config.institutionName || config.institutionShortName || 'Institución';
    const logo = config.logoUrl ? new URL(config.logoUrl, window.location.origin).href : '';
    const period = new Date(`${reportMonth}-01T12:00:00`).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
    const printedAt = new Date().toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' });
    printWindow.document.write(`<!doctype html><html lang="es"><head><meta charset="UTF-8"><title>Informe individual de asistencia</title><style>
      @page{size:A4 portrait;margin:13mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#1e293b;margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}.topline{height:8px;background:linear-gradient(90deg,${primary},${secondary});margin-bottom:22px}.brand{display:flex;align-items:center;gap:14px;border-bottom:2px solid ${primary};padding-bottom:14px;margin-bottom:20px}.logo{width:66px;height:66px;object-fit:contain}.institution{font-size:10px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:${primary};margin-bottom:5px}.eyebrow{font-size:9px;color:#64748b;text-transform:uppercase;letter-spacing:1.2px}.title{font-size:23px;font-weight:800;margin:0 0 5px;color:#172033}.subtitle{font-size:12px;color:#475569;margin:0}.meta{margin-left:auto;text-align:right;font-size:9px;color:#64748b;line-height:1.6}.period{display:inline-block;background:${primary};color:white;padding:5px 9px;border-radius:20px;font-weight:700;font-size:10px;margin-top:6px}.person{background:${primary}0D;border-left:4px solid ${primary};padding:12px 14px;border-radius:7px;margin:18px 0}.person strong{font-size:15px}.person span{display:block;font-size:10px;color:#64748b;margin-top:4px}.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:9px;margin:14px 0}.stat{border:1px solid #dbe2ea;border-top:3px solid ${primary};border-radius:8px;padding:12px}.stat strong{display:block;font-size:22px;color:${primary}}.stat span{font-size:9px;text-transform:uppercase;color:#64748b;font-weight:700}h2{font-size:13px;margin:23px 0 9px;color:${primary}}.summary{font-size:10px;color:#475569;background:#f8fafc;border-radius:7px;padding:10px 12px;margin-top:12px}table{width:100%;border-collapse:collapse;font-size:10px}th,td{border:1px solid #d7dee8;padding:8px;text-align:left}thead th{background:${primary};color:white;font-size:9px;text-transform:uppercase;letter-spacing:.5px}tbody tr:nth-child(even){background:#f8fafc}.footer{margin-top:28px;padding-top:9px;border-top:1px solid #dbe2ea;display:flex;justify-content:space-between;color:#94a3b8;font-size:8px}.signature{margin-top:38px;display:flex;justify-content:flex-end}.signature span{border-top:1px solid #64748b;padding:7px 24px 0;font-size:9px;color:#64748b}@media print{.topline{break-after:avoid}}
      </style></head><body><div class="topline"></div><header class="brand">${logo ? `<img class="logo" src="${escapeHtml(logo)}" alt="Logo institucional" onerror="this.style.display='none'">` : ''}<div><div class="institution">${escapeHtml(institution)}</div><div class="eyebrow">Registro institucional</div><h1 class="title">Informe individual de asistencia</h1><p class="subtitle">Seguimiento de concurrencia y trayectoria</p><span class="period">${escapeHtml(period)}</span></div><div class="meta">Emitido el<br><strong>${escapeHtml(printedAt)}</strong></div></header><div class="person"><strong>${escapeHtml(person.studentName)}</strong><span>${escapeHtml(activeAttendanceMode === 'daily' ? 'Modalidad institucional' : groupLabel)}: ${escapeHtml(activeAttendanceMode === 'daily' ? 'Presentismo general' : (selectedGroup?.name || '—'))} · ${escapeHtml(activeAttendanceMode === 'daily' ? 'Día completo' : turnNameForPrint())}</span></div><div class="stats"><div class="stat"><strong>${individualStats.percentage}%</strong><span>Asistencia efectiva</span></div><div class="stat"><strong>${individualStats.late}</strong><span>Tardanzas</span></div><div class="stat"><strong>${individualStats.absent}</strong><span>Ausencias</span></div></div><div class="summary">Presentes: <strong>${individualStats.present}</strong> · Ausencias justificadas: <strong>${individualStats.justified}</strong> · Jornadas registradas: <strong>${individualStats.total}</strong></div><h2>Observaciones</h2><table><thead><tr><th>Fecha</th><th>Estado</th><th>Observación</th></tr></thead><tbody>${observationRows || '<tr><td colspan="3">No hay observaciones individuales en este período.</td></tr>'}</tbody></table><div class="signature"><span>Firma y sello</span></div><footer class="footer"><span>${escapeHtml(institution)} · CENTRA</span><span>Documento generado el ${escapeHtml(printedAt)}</span></footer><script>window.addEventListener('load',()=>setTimeout(()=>window.print(),350));</script></body></html>`);
    printWindow.document.close();
  };

  const printMonthlyReport = () => {
    const groupName = activeAttendanceMode === 'daily' ? 'Presentismo general' : (selectedGroup?.name || 'Grupo');
    const turnName = activeAttendanceMode === 'daily' ? 'Día completo' : (availableTurns.find(item => item.id === selectedTurnId)?.name || 'Sin turno');
    const headers = reportDays.map(day => `<th>${escapeHtml(day.slice(-2))}</th>`).join('');
    const body = reportPeople.map(person => {
      const cells = reportDays.map(day => {
        const status = person.statuses[day];
        const tone = status === 'present' ? '#e8f5ed' : status === 'absent' ? '#fdecec' : status === 'late' ? '#fff4df' : status === 'justified' ? '#eaf1ff' : '#ffffff';
        const ink = status === 'present' ? '#17633a' : status === 'absent' ? '#a32626' : status === 'late' ? '#8a5700' : status === 'justified' ? '#244f9e' : '#64748b';
        return `<td style="background:${tone};color:${ink};font-weight:700">${escapeHtml(status ? getStatusShort(attendanceSettings, status) : '·')}</td>`;
      }).join('');
      return `<tr><th>${escapeHtml(person.studentName)}</th>${cells}</tr>`;
    }).join('');
    const printWindow = window.open('', '_blank', 'width=1200,height=850');
    if (!printWindow) {
      setMessage('El navegador bloqueó la ventana de impresión.');
      return;
    }
    const primary = config.primaryColor || '#6d28d9';
    const secondary = config.secondaryColor || '#f97316';
    const institution = config.institutionName || config.institutionShortName || 'Institución';
    const logo = config.logoUrl ? new URL(config.logoUrl, window.location.origin).href : '';
    const period = new Date(`${reportMonth}-01T12:00:00`).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' });
    const printedAt = new Date().toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' });
    printWindow.document.write(`<!doctype html><html lang="es"><head><meta charset="UTF-8"><title>Planilla mensual de asistencia</title><style>
      @page{size:A4 landscape;margin:9mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#1e293b;margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}.topline{height:7px;background:linear-gradient(90deg,${primary},${secondary});margin-bottom:15px}.brand{display:flex;align-items:center;gap:12px;border-bottom:2px solid ${primary};padding-bottom:10px;margin-bottom:13px}.logo{width:54px;height:54px;object-fit:contain}.institution{font-size:9px;font-weight:800;letter-spacing:1.4px;text-transform:uppercase;color:${primary};margin-bottom:3px}.eyebrow{font-size:8px;color:#64748b;text-transform:uppercase;letter-spacing:1px}.title{font-size:19px;font-weight:800;margin:2px 0;color:#172033}.meta{margin-left:auto;text-align:right;font-size:8px;color:#64748b;line-height:1.5}.period{display:inline-block;background:${primary};color:white;padding:4px 8px;border-radius:15px;font-weight:700;font-size:9px;margin-top:3px}.details{display:flex;gap:22px;font-size:9px;color:#475569;margin:10px 0 12px}.details strong{color:#172033}table{width:100%;border-collapse:collapse;font-size:8px;table-layout:fixed}th,td{border:1px solid #cbd5e1;padding:4px 2px;text-align:center;height:23px}thead th{background:${primary};color:white;font-size:8px;font-weight:700}thead th:first-child{width:170px}tbody th{text-align:left;padding-left:7px;background:${primary}0D;font-size:8px;font-weight:700}tbody tr:nth-child(even) th{background:#f1f5f9}.legend{display:flex;gap:15px;flex-wrap:wrap;font-size:8px;margin-top:12px;color:#475569}.key{display:inline-flex;align-items:center;gap:4px}.dot{width:9px;height:9px;border-radius:2px;display:inline-block}.footer{margin-top:13px;padding-top:7px;border-top:1px solid #dbe2ea;display:flex;justify-content:space-between;color:#94a3b8;font-size:7px}@media print{thead{display:table-header-group}tr{break-inside:avoid}}
      </style></head><body><div class="topline"></div><header class="brand">${logo ? `<img class="logo" src="${escapeHtml(logo)}" alt="Logo institucional" onerror="this.style.display='none'">` : ''}<div><div class="institution">${escapeHtml(institution)}</div><div class="eyebrow">Registro institucional · Planilla de concurrencia</div><h1 class="title">Planilla mensual de asistencia</h1><span class="period">${escapeHtml(period)}</span></div><div class="meta">Fecha de impresión<br><strong>${escapeHtml(printedAt)}</strong></div></header><div class="details"><span><strong>${escapeHtml(activeAttendanceMode === 'daily' ? 'Modalidad' : groupLabel)}:</strong> ${escapeHtml(groupName)}</span><span><strong>${activeAttendanceMode === 'daily' ? 'Jornada' : 'Turno'}:</strong> ${escapeHtml(turnName)}</span><span><strong>${escapeHtml(personLabel)}s:</strong> ${reportPeople.length}</span><span><strong>Jornadas:</strong> ${reportDays.length}</span></div><table><thead><tr><th>${escapeHtml(personLabel)}</th>${headers}</tr></thead><tbody>${body || `<tr><td colspan="${reportDays.length + 1}">No hay registros para este período.</td></tr>`}</tbody></table><div class="legend"><span class="key"><i class="dot" style="background:#e8f5ed"></i>P: Presente</span><span class="key"><i class="dot" style="background:#fdecec"></i>A: Ausente</span>${activeAttendanceMode === 'daily' ? '' : '<span class="key"><i class="dot" style="background:#fff4df"></i>T: Tarde</span><span class="key"><i class="dot" style="background:#eaf1ff"></i>J: Ausencia justificada</span>'}<span class="key">· Sin registro</span></div><footer class="footer"><span>${escapeHtml(institution)} · CENTRA</span><span>Documento generado el ${escapeHtml(printedAt)}</span></footer><script>window.addEventListener('load',()=>setTimeout(()=>window.print(),350));</script></body></html>`);
    printWindow.document.close();
  };

  const turnNameForPrint = () => availableTurns.find(item => item.id === selectedTurnId)?.name || 'Sin turno';

  const presentCount = rows.filter(row => row.status === 'present').length;
  const absentCount = rows.filter(row => row.status === 'absent').length;
  const lateCount = activeAttendanceMode === 'daily' ? 0 : rows.filter(row => row.status === 'late').length;
  const justifiedCount = activeAttendanceMode === 'daily' ? 0 : rows.filter(row => row.status === 'justified').length;
  const isLoading = loadingStudents || loadingGroups;
  const personLabel = config.labels?.person || (config.institutionMode === 'day_center' ? 'Concurrente' : config.institutionMode === 'clinic' ? 'Paciente' : 'Estudiante');
  const groupLabel = config.labels?.group || (config.institutionMode === 'day_center' ? 'Taller' : config.institutionMode === 'clinic' ? 'Espacio' : 'Grupo');

  return (
    <div className="w-full min-w-0 max-w-full space-y-5 overflow-x-clip pb-8" style={{ color: 'var(--app-text)' }}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--app-primary)' }}>
            <CalendarDays size={18} /> REGISTRO INSTITUCIONAL
          </div>
          <h1 className="mt-1 text-2xl font-black">Asistencia</h1>
          <p className="mt-1 text-sm text-slate-500">Registro diario, seguimiento e informes por grupo y turno.</p>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <button type="button" onClick={() => setActiveSection('register')} className={`rounded-xl px-4 py-2 text-sm font-bold ${activeSection === 'register' ? 'text-white' : 'bg-white text-slate-600 border border-slate-200'}`} style={activeSection === 'register' ? { background: 'var(--app-primary)' } : {}}>Tomar asistencia</button>
          <button type="button" onClick={() => setActiveSection('report')} className={`rounded-xl px-4 py-2 text-sm font-bold ${activeSection === 'report' ? 'text-white' : 'bg-white text-slate-600 border border-slate-200'}`} style={activeSection === 'report' ? { background: 'var(--app-primary)' } : {}}>Informes</button>
        </div>
      </div>

      {message && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm" role="status">
          <span>{message}</span>
          <button type="button" onClick={() => setMessage('')} aria-label="Cerrar aviso"><X size={16} /></button>
        </div>
      )}

      {studentsError && <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">No se pudieron cargar todos los datos de personas. Revisá la consola o los permisos de lectura.</div>}

      {configuredAttendanceMode === 'both' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Tipo de registro</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button type="button" onClick={() => setActiveAttendanceMode('daily')} className={`rounded-xl px-4 py-3 text-sm font-extrabold transition ${activeAttendanceMode === 'daily' ? 'text-white shadow-sm' : 'bg-slate-50 text-slate-600'}`} style={activeAttendanceMode === 'daily' ? { background: 'var(--app-primary)' } : {}}>Presentismo general del día</button>
            <button type="button" onClick={() => setActiveAttendanceMode('group')} className={`rounded-xl px-4 py-3 text-sm font-extrabold transition ${activeAttendanceMode === 'group' ? 'text-white shadow-sm' : 'bg-slate-50 text-slate-600'}`} style={activeAttendanceMode === 'group' ? { background: 'var(--app-primary)' } : {}}>Asistencia por grupo o taller</button>
          </div>
        </div>
      )}

      <div className={`grid min-w-0 grid-cols-1 gap-3 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 shadow-sm ${activeAttendanceMode === 'daily' ? 'md:grid-cols-2' : 'md:grid-cols-3'}`}>
        {activeAttendanceMode === 'group' ? (<>
          <label className="block text-xs font-bold uppercase tracking-wide text-slate-500">
            {groupLabel}
            <select value={selectedGroupId} onChange={event => setSelectedGroupId(event.target.value)} disabled={isLoading || !groups.length} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-semibold text-slate-800 outline-none focus:border-[var(--app-primary)]">
              <option value="">Seleccionar {groupLabel.toLowerCase()}</option>
              {groups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
            </select>
          </label>
          <label className="block text-xs font-bold uppercase tracking-wide text-slate-500">
            Turno
            <select value={selectedTurnId} onChange={event => setSelectedTurnId(event.target.value)} disabled={!selectedGroup} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-semibold text-slate-800 outline-none focus:border-[var(--app-primary)]">
              {availableTurns.map(turn => <option key={turn.id || 'no-turn'} value={turn.id}>{turn.name}</option>)}
            </select>
          </label>
        </>) : (
          <div className="flex items-center rounded-xl border border-[var(--app-primary)]/20 bg-[var(--app-primary-soft)] px-4 py-3 text-sm font-bold" style={{ color: 'var(--app-primary)' }}>Presentismo institucional · Todas las personas activas</div>
        )}
        {activeSection === 'register' ? (
          <label className="block text-xs font-bold uppercase tracking-wide text-slate-500">
            Fecha de asistencia
            <input type="date" value={selectedDate} max={todayISO()} onChange={event => setSelectedDate(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-semibold text-slate-800 outline-none focus:border-[var(--app-primary)]" />
          </label>
        ) : (
          <label className="block text-xs font-bold uppercase tracking-wide text-slate-500">
            Período del informe
            <input type="month" value={reportMonth} onChange={event => setReportMonth(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-semibold text-slate-800 outline-none focus:border-[var(--app-primary)]" />
          </label>
        )}
      </div>

      {activeSection === 'register' ? (
        <>
          <div className={`grid grid-cols-2 gap-3 ${activeAttendanceMode === 'daily' ? 'sm:grid-cols-2' : 'sm:grid-cols-4'}`}>
            {[
              { label: 'Presentes', value: presentCount, tone: 'text-emerald-700 bg-emerald-50' },
              { label: 'Ausentes', value: absentCount, tone: 'text-rose-700 bg-rose-50' },
              { label: 'Tardanzas', value: lateCount, tone: 'text-amber-700 bg-amber-50' },
              { label: 'Justificadas', value: justifiedCount, tone: 'text-sky-700 bg-sky-50' }
            ].map(item => <div key={item.label} className={`rounded-2xl p-4 ${item.tone}`}><div className="text-2xl font-black">{item.value}</div><div className="mt-1 text-xs font-bold uppercase tracking-wide">{item.label}</div></div>)}
          </div>

          <div className="w-full min-w-0 max-w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-extrabold">Listado de {personLabel.toLowerCase()}s</h2>
                <p className="mt-1 text-xs text-slate-500">{formatDate(selectedDate)} · {rows.length} personas · {sessionId ? 'Registro existente' : 'Nueva jornada'}</p>
              </div>
              <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap">
                <button type="button" onClick={markAllPresent} disabled={!rows.length || loadingSession} className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800">Todos presentes</button>
                <button type="button" onClick={markAllAbsent} disabled={!rows.length || loadingSession} className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800">Todos ausentes</button>
              </div>
            </div>

            <div className="border-b border-slate-100 p-3">
              <div className="relative w-full max-w-sm">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input value={searchTerm} onChange={event => setSearchTerm(event.target.value)} placeholder={`Buscar ${personLabel.toLowerCase()}...`} className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-[var(--app-primary)]" />
              </div>
            </div>

            {loadingSession || isLoading ? (
              <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500"><Loader2 size={18} className="animate-spin" /> Cargando asistencia...</div>
            ) : activeAttendanceMode === 'group' && !selectedGroup ? (
              <div className="p-10 text-center text-sm text-slate-500">Primero seleccioná un {groupLabel.toLowerCase()}.</div>
            ) : !rows.length ? (
              <div className="p-10 text-center"><Users size={30} className="mx-auto text-slate-300" /><p className="mt-3 font-bold text-slate-700">No hay personas asignadas a este grupo y turno.</p><p className="mt-1 text-sm text-slate-500">Revisá las asignaciones desde Organización.</p></div>
            ) : (
              <div className="min-w-0 divide-y divide-slate-100">
                {visibleRows.map((row, index) => (
                  <div key={row.studentId} className="grid min-w-0 grid-cols-1 gap-3 p-3 sm:p-4 lg:grid-cols-[minmax(180px,1.2fr)_minmax(260px,1.5fr)_130px_minmax(180px,1fr)] lg:items-center">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-black" style={{ background: 'var(--app-primary-soft)', color: 'var(--app-primary)' }}>{index + 1}</div>
                      <div className="min-w-0"><div className="truncate text-sm font-bold text-slate-800">{row.studentName}</div>{row.historicalOnly && <div className="text-[10px] font-bold uppercase tracking-wide text-amber-700">Registro histórico</div>}</div>
                    </div>
                    <div className="grid w-full min-w-0 grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                      {statusOptions.map(status => {
                        const selected = row.status === status.id;
                        const tones = {
                          present: selected ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-emerald-700 border-emerald-200',
                          absent: selected ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-rose-700 border-rose-200',
                          late: selected ? 'bg-amber-500 text-white border-amber-500' : 'bg-white text-amber-700 border-amber-200',
                          justified: selected ? 'bg-sky-600 text-white border-sky-600' : 'bg-white text-sky-700 border-sky-200'
                        };
                        return <button key={status.id} type="button" onClick={() => updateRow(row.studentId, 'status', status.id)} className={`${activeAttendanceMode === 'daily' ? 'w-full min-w-0 rounded-xl px-2 py-3 text-sm sm:w-auto sm:min-w-32 sm:px-5' : 'w-full min-w-0 rounded-xl px-2 py-3 text-sm sm:w-auto sm:rounded-lg sm:px-3 sm:py-2 sm:text-xs'} border font-extrabold leading-tight transition ${tones[status.id] || (selected ? 'bg-slate-700 text-white' : 'bg-white text-slate-600 border-slate-200')}`} title={status.label}>{activeAttendanceMode === 'daily' ? status.label : (status.shortLabel || status.label)}</button>;
                      })}
                    </div>
                    <div>
                      {activeAttendanceMode !== 'daily' && row.status === 'late' && attendanceSettings.allowArrivalTime !== false ? (
                        <label className="flex items-center gap-2 text-xs font-semibold text-slate-500"><Clock3 size={15} /><input type="time" value={row.arrivalTime || ''} onChange={event => updateRow(row.studentId, 'arrivalTime', event.target.value)} className="w-full rounded-lg border border-slate-200 px-2 py-2 text-sm text-slate-700" /></label>
                      ) : <span className="text-xs text-slate-400">{getStatusLabel(attendanceSettings, row.status)}</span>}
                    </div>
                    {attendanceSettings.allowObservations !== false ? <input value={row.observation || ''} onChange={event => updateRow(row.studentId, 'observation', event.target.value)} placeholder="Observación individual..." className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs outline-none focus:border-[var(--app-primary)]" /> : <span />}
                  </div>
                ))}
                {visibleRows.length === 0 && <div className="p-8 text-center text-sm text-slate-500">No hay coincidencias con esa búsqueda.</div>}
              </div>
            )}

            {attendanceSettings.allowGeneralObservations !== false && (
              <div className="min-w-0 border-t border-slate-100 bg-slate-50 p-3 sm:p-4">
                <label className="block text-xs font-bold uppercase tracking-wide text-slate-500">Observación general de la jornada</label>
                <textarea value={generalObservation} onChange={event => setGeneralObservation(event.target.value)} rows={2} placeholder="Novedades generales del día o de la institución..." className="mt-2 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm outline-none focus:border-[var(--app-primary)]" />
              </div>
            )}
            <div className="flex min-w-0 flex-col gap-3 border-t border-slate-100 p-3 sm:p-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-slate-500">Los registros conservan los datos de la persona y la modalidad utilizada al momento de la toma.</p>
              <button type="button" onClick={handleSave} disabled={saving || loadingSession || !rows.length} className="inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-extrabold text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto" style={{ background: 'var(--app-primary)' }}>
                {saving ? <Loader2 size={17} className="animate-spin" /> : <Save size={17} />}
                {saving ? 'Guardando...' : sessionId ? 'Actualizar asistencia' : 'Guardar asistencia'}
              </button>
            </div>
          </div>
        </>
      ) : (
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div><h2 className="text-lg font-extrabold">Planilla mensual</h2><p className="mt-1 text-sm text-slate-500">{activeAttendanceMode === 'daily' ? 'Presentismo institucional: solo incluye días con registro general.' : 'Solo incluye las fechas en las que se registró asistencia.'}</p></div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={loadMonthlyReport} disabled={reportLoading} className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-700">Actualizar</button>
              <button type="button" onClick={printMonthlyReport} disabled={!reportSessions.length} className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold text-white disabled:opacity-40" style={{ background: 'var(--app-primary)' }}><Printer size={16} /> Imprimir planilla</button>
            </div>
          </div>
          {reportLoading ? <div className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500"><Loader2 size={18} className="animate-spin" /> Preparando informe...</div> : !reportSessions.length ? <div className="rounded-xl bg-slate-50 p-10 text-center"><FileText size={30} className="mx-auto text-slate-300" /><p className="mt-3 font-bold text-slate-700">Todavía no hay jornadas registradas en este período.</p><p className="mt-1 text-sm text-slate-500">Cuando guardes asistencias, aparecerán acá.</p></div> : (
            <>
              <div className="flex flex-wrap gap-2 text-xs text-slate-500"><span className="rounded-lg bg-slate-100 px-3 py-2">{reportSessions.length} jornadas registradas</span><span className="rounded-lg bg-slate-100 px-3 py-2">{reportPeople.length} personas</span></div>
              <div className="w-full min-w-0 max-w-full overscroll-x-contain overflow-x-auto rounded-xl border border-slate-200">
                <table className="min-w-full border-collapse text-xs">
                  <thead><tr className="bg-slate-50"><th className="sticky left-0 min-w-48 border-b border-r border-slate-200 bg-slate-50 px-3 py-3 text-left font-extrabold">{personLabel}</th>{reportDays.map(day => <th key={day} className="min-w-9 border-b border-r border-slate-200 px-2 py-3 font-extrabold">{day.slice(-2)}</th>)}</tr></thead>
                  <tbody>{reportPeople.map(person => <tr key={person.studentId} className="hover:bg-slate-50"><th className="sticky left-0 border-b border-r border-slate-100 bg-white px-3 py-2 text-left font-semibold">{person.studentName}</th>{reportDays.map(day => <td key={day} className="border-b border-r border-slate-100 px-2 py-2 text-center font-bold">{person.statuses[day] ? getStatusShort(attendanceSettings, person.statuses[day]) : '·'}</td>)}</tr>)}</tbody>
                </table>
              </div>
              <div className="mt-6 rounded-xl border border-slate-200 p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                  <label className="block flex-1 text-xs font-bold uppercase tracking-wide text-slate-500">Informe individual
                    <select value={selectedReportStudentId} onChange={event => setSelectedReportStudentId(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm font-semibold text-slate-800">
                      {reportPeople.map(person => <option key={person.studentId} value={person.studentId}>{person.studentName}</option>)}
                    </select>
                  </label>
                  <button type="button" onClick={printIndividualReport} disabled={!selectedReportStudentId} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-3 text-sm font-bold text-slate-700 disabled:opacity-40"><Printer size={16} /> Imprimir informe individual</button>
                </div>
                {selectedReportStudentId && <>
                  <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
                    {[['Asistencia efectiva', `${individualStats.percentage}%`], ['Presentes', individualStats.present], ['Tardanzas', individualStats.late], ['Ausentes', individualStats.absent], ['Justificadas', individualStats.justified]].map(([label, value]) => <div key={label} className="rounded-lg bg-slate-50 p-3"><div className="text-lg font-black text-slate-800">{value}</div><div className="mt-1 text-[10px] font-bold uppercase text-slate-500">{label}</div></div>)}
                  </div>
                  <p className="mt-3 text-xs text-slate-500">{activeAttendanceMode === 'daily' ? 'El porcentaje considera los días con presentismo institucional registrado.' : 'El porcentaje considera presentes y tardanzas sobre el total de jornadas registradas. Las ausencias justificadas se informan por separado.'}</p>
                  <div className="mt-3 space-y-2">
                    {selectedReportRecords.filter(record => record.observation).map(record => <div key={record.id || `${record.date}-${record.studentId}`} className="rounded-lg bg-amber-50 px-3 py-2 text-xs"><strong>{formatDate(record.date)} · {getStatusLabel(attendanceSettings, record.status)}:</strong> {record.observation}</div>)}
                    {!selectedReportRecords.some(record => record.observation) && <p className="text-xs text-slate-400">No hay observaciones individuales en este período.</p>}
                  </div>
                </>}
              </div>
              <p className="text-xs text-slate-500">{activeAttendanceMode === 'daily' ? 'Referencias: P presente · A ausente.' : 'Referencias: P presente · A ausente · T tarde · J ausencia justificada.'}</p>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default AttendanceView;
