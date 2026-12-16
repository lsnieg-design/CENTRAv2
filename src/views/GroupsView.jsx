import { normalizeAppConfig, canAccessModule } from '../config';
import React, { useEffect, useMemo, useState } from 'react';
import {
  User,
  FileText,
  Plus,
  Users,
  Grid,
  ChevronRight,
  Printer,
  MessageSquare,
  Send,
  Edit3,
  X,
  Search,
  Settings2,
  UserPlus,
  UsersRound,
  Save,
  Zap,
  Phone,
  Mail,
  MapPin,
  CalendarDays,
  Clock3,
  ExternalLink,
  Trash2,
  Check
} from 'lucide-react';
import {
  doc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  orderBy,
  onSnapshot,
  addDoc,
  getDocs,
  serverTimestamp
} from 'firebase/firestore';
import { createGroup, updateGroup } from '../data/groups';
import {
  createStaffGroupAssignment,
  closeStaffGroupAssignment,
  getStaffGroupAssignmentsForGroup,
  createStudentGroupAssignment,
  closeStudentGroupAssignment
} from '../data/assignments';
import { COLLECTIONS } from '../data/collections';
import { useStudents, useStaff } from '../data/hooks';

const BASE = (db, appId, collectionName) =>
  collection(db, 'artifacts', appId, 'public', 'data', collectionName);

const DOC = (db, appId, collectionName, id) =>
  doc(db, 'artifacts', appId, 'public', 'data', collectionName, id);

const normalizeText = value =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const calculateAge = birthDate => {
  if (!birthDate) return null;
  try {
    const raw = String(birthDate);
    const birth = new Date(raw.includes('T') ? raw : `${raw}T12:00:00`);
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
    return age;
  } catch {
    return null;
  }
};

const formatDate = value => {
  if (!value) return '';
  try {
    if (value?.toDate) return value.toDate().toLocaleDateString('es-AR');
    const raw = String(value);
    const date = new Date(raw.includes('T') ? raw : `${raw}T12:00:00`);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleDateString('es-AR');
  } catch {
    return '';
  }
};

const formatDateTime = value => {
  if (!value) return '';
  try {
    const date = value?.toDate ? value.toDate() : new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    return `${date.toLocaleDateString('es-AR')} · ${date.toLocaleTimeString('es-AR', {
      hour: '2-digit',
      minute: '2-digit'
    })}`;
  } catch {
    return '';
  }
};

const escapeHtml = value =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');

// Colores institucionales: se leen desde Configuración > Apariencia.
const normalizeHexColor = (value, fallback) => {
  const color = String(value || '').trim();
  if (/^#[0-9a-f]{6}$/i.test(color)) return color;
  if (/^#[0-9a-f]{3}$/i.test(color)) {
    return `#${color.slice(1).split('').map(char => char + char).join('')}`;
  }
  return fallback;
};

const colorWithAlpha = (hexColor, alpha = 0.1) => {
  const hex = normalizeHexColor(hexColor, '#000000').slice(1);
  const value = parseInt(hex, 16);
  const red = (value >> 16) & 255;
  const green = (value >> 8) & 255;
  const blue = value & 255;
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
};

const getAssignmentPlacements = assignment => {
  if (!assignment) return [];
  if (Array.isArray(assignment.placements) && assignment.placements.length > 0) {
    return assignment.placements;
  }
  const groupId = assignment.groupId || '';
  const turnIds = Array.isArray(assignment.turnIds) ? assignment.turnIds : [];
  if (!groupId) return [];
  if (turnIds.length === 0) return [{ groupId, turnId: '' }];
  return turnIds.map(turnId => ({ groupId, turnId }));
};

const getCurrentAssignment = student =>
  student?.groupAssignments?.find(
    assignment => assignment.status === 'active' && !assignment.validTo
  ) || null;

const INCIDENT_TYPES = [
  {
    label: 'Trabajó muy bien',
    emoji: '🌟',
    severity: 'positive',
    className: 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
  },
  {
    label: 'Buena disposición',
    emoji: '😊',
    severity: 'positive',
    className: 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
  },
  {
    label: 'Logro / aprendizaje',
    emoji: '🏆',
    severity: 'positive',
    className: 'bg-teal-50 border-teal-200 text-teal-800 hover:bg-teal-100'
  },
  {
    label: 'Participación',
    emoji: '🙌',
    severity: 'positive',
    className: 'bg-cyan-50 border-cyan-200 text-cyan-800 hover:bg-cyan-100'
  },
  {
    label: 'Crisis / desregulación',
    emoji: '😭',
    severity: 'medium',
    className: 'bg-orange-50 border-orange-200 text-orange-800 hover:bg-orange-100'
  },
  {
    label: 'Conflicto / agresión',
    emoji: '✊',
    severity: 'high',
    className: 'bg-red-50 border-red-200 text-red-800 hover:bg-red-100'
  },
  {
    label: 'Fuga / intento',
    emoji: '🏃',
    severity: 'high',
    className: 'bg-red-50 border-red-200 text-red-800 hover:bg-red-100'
  },
  {
    label: 'Ausentismo',
    emoji: '🏠',
    severity: 'medium',
    className: 'bg-blue-50 border-blue-200 text-blue-800 hover:bg-blue-100'
  }
];

export function GroupsView({
  user,
  db,
  appId,
  setActiveTab,
  onSelectStudent,
  notificationGroupId = null,
  onNotificationGroupOpened
}) {
  const { students } = useStudents(db, appId, { activeOnly: true });
  const { staff: staffList } = useStaff(db, appId, { activeOnly: true });

  const [groups, setGroups] = useState([]);
  const [staffAssignments, setStaffAssignments] = useState([]);
  const [institutionConfig, setInstitutionConfig] = useState(() =>
    normalizeAppConfig({})
  );

  const [selectedTurnId, setSelectedTurnId] = useState('all');
  const [selectedGroupDetails, setSelectedGroupDetails] = useState(null);
  const [managingMembersGroup, setManagingMembersGroup] = useState(null);
  const [savingMemberId, setSavingMemberId] = useState(null);
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [showBitacoraModal, setShowBitacoraModal] = useState(null);
  const [bitacoraEntries, setBitacoraEntries] = useState([]);
  const [groupMessages, setGroupMessages] = useState({});
  const [editingGroup, setEditingGroup] = useState(null);
  const [staffSelections, setStaffSelections] = useState({});
  const [updatingGroup, setUpdatingGroup] = useState(false);
  const [newNote, setNewNote] = useState('');
  const [isWriting, setIsWriting] = useState(false);
  const [savingIncident, setSavingIncident] = useState(false);
  const [editingBitacoraEntry, setEditingBitacoraEntry] = useState(null);
  const [editingBitacoraText, setEditingBitacoraText] = useState('');
  const [showPrintOptions, setShowPrintOptions] = useState(false);
  const [groupsToPrint, setGroupsToPrint] = useState([]);
  const [printMode, setPrintMode] = useState('students');
  // Selección de datos que se incluirán en la impresión de grupos.
  // Se comparte para imprimir todos los grupos o uno en particular.
  const [printFields, setPrintFields] = useState({
    photo: true,
    fullName: true,
    dni: true,
    age: true,
    birthDate: true,
    level: false,
    healthInsurance: false,
    address: false,
    phoneEmail: false,
    familyContacts: false,
    emergencyContact: false,
    cud: false
  });
  const [searchTerm, setSearchTerm] = useState('');

  const institutionMode = institutionConfig?.institutionMode || 'school';
  const customLabels = institutionConfig?.labels || {};

  const brandPrimary = normalizeHexColor(institutionConfig?.primaryColor, '#6d28d9');
  const brandSecondary = normalizeHexColor(institutionConfig?.secondaryColor, '#f97316');
  const brandBackground = normalizeHexColor(institutionConfig?.backgroundColor, '#f8fafc');
  const brandText = normalizeHexColor(institutionConfig?.textColor, '#1e293b');
  const brandPrimarySoft = colorWithAlpha(brandPrimary, 0.10);
  const brandSecondarySoft = colorWithAlpha(brandSecondary, 0.12);

  const personLabel = (
    customLabels.person && customLabels.person !== 'Estudiante'
      ? customLabels.person
      : institutionMode === 'day_center'
      ? 'concurrente'
      : institutionMode === 'clinic'
      ? 'paciente'
      : customLabels.person || 'estudiante'
  ).toLowerCase();

  const personLabelPlural = (
    customLabels.people && customLabels.people !== 'Estudiantes'
      ? customLabels.people
      : institutionMode === 'day_center'
      ? 'concurrentes'
      : institutionMode === 'clinic'
      ? 'pacientes'
      : customLabels.people || 'estudiantes'
  ).toLowerCase();

  const groupLabel = (
    customLabels.group && customLabels.group !== 'Grupo'
      ? customLabels.group
      : institutionMode === 'day_center'
      ? 'taller'
      : institutionMode === 'clinic'
      ? 'espacio'
      : customLabels.group || 'grupo'
  ).toLowerCase();

  const groupLabelPlural = (
    customLabels.groups && customLabels.groups !== 'Grupos'
      ? customLabels.groups
      : institutionMode === 'day_center'
      ? 'talleres'
      : institutionMode === 'clinic'
      ? 'espacios'
      : customLabels.groups || 'grupos'
  ).toLowerCase();

  const isManagement =
    user?.rol === 'admin' ||
    user?.rol === 'super-admin' ||
    user?.accessRoleId === 'admin' ||
    canAccessModule(institutionConfig, user?.role, 'admin') ||
    [
      'admin',
      'super-admin',
      'Equipo Directivo',
      'Equipo Técnico',
      'Administración'
    ].includes(user?.role);

  const scheduleTypeOptions = useMemo(
    () =>
      (Array.isArray(institutionConfig.scheduleTypes)
        ? institutionConfig.scheduleTypes
        : []
      ).map((item, index) => {
        if (typeof item === 'string') {
          return {
            id: item.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
            name: item
          };
        }
        return {
          id: item?.id || `jornada_${index + 1}`,
          name: item?.name || item?.label || `Jornada ${index + 1}`
        };
      }),
    [institutionConfig.scheduleTypes]
  );

  const turnOptions = useMemo(
    () =>
      (Array.isArray(institutionConfig.turns)
        ? institutionConfig.turns
        : []
      ).map((turn, index) => {
        if (typeof turn === 'string') {
          return {
            id: `turno_${index + 1}`,
            name: turn
          };
        }
        return {
          id: turn?.id || `turno_${index + 1}`,
          name: turn?.name || turn?.label || `Turno ${index + 1}`
        };
      }),
    [institutionConfig.turns]
  );

  const roleOptions = useMemo(
    () =>
      (Array.isArray(institutionConfig.roles)
        ? institutionConfig.roles
        : []
      ).map((role, index) => {
        if (typeof role === 'string') {
          return {
            id: role.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
            name: role,
            requiredForGroup: false
          };
        }
        return {
          id: role?.id || `rol_${index + 1}`,
          name: role?.name || role?.label || `Rol ${index + 1}`,
          requiredForGroup: Boolean(role?.requiredForGroup)
        };
      }),
    [institutionConfig.roles]
  );

  const defaultGroupRole =
    roleOptions.find(role => role.requiredForGroup) ||
    roleOptions[0] ||
    null;

  const normalizeRoles = roles => {
    const result = Array.isArray(roles) ? [...roles] : [];
    if (result.length === 0 && defaultGroupRole?.id) {
      result.unshift(defaultGroupRole.id);
    }
    return [...new Set(result)];
  };

  const getTurnLabel = turnId =>
    turnOptions.find(turn => turn.id === turnId)?.name ||
    turnOptions.find(
      turn => normalizeText(turn.name) === normalizeText(turnId)
    )?.name ||
    turnId ||
    '';

  const getRoleLabel = roleId =>
    roleOptions.find(role => role.id === roleId)?.name ||
    roleId ||
    'Rol';

  const getScheduleTypeLabel = scheduleType =>
    scheduleTypeOptions.find(item => item.id === scheduleType)?.name ||
    scheduleType ||
    '';

  // Detecta automáticamente si corresponde Jornada Simple o Doble según los turnos reales en los que participa
  const resolveScheduleTypeFromPlacements = (placements = [], fallbackSchedule = '') => {
    if (!Array.isArray(placements) || placements.length === 0) return '';

    const activeTurnIds = new Set();

    placements.forEach(p => {
      const grp = groups.find(g => g.id === p.groupId);
      const groupTurns = Array.isArray(grp?.turnIds) && grp.turnIds.length > 0
        ? grp.turnIds
        : grp?.turnId
        ? [grp.turnId]
        : [];

      if (groupTurns.length === 1) {
        activeTurnIds.add(groupTurns[0]);
      } else if (p.turnId && (groupTurns.length === 0 || groupTurns.includes(p.turnId))) {
        activeTurnIds.add(p.turnId);
      } else if (groupTurns[0]) {
        activeTurnIds.add(groupTurns[0]);
      }
    });

    const isDouble = activeTurnIds.size > 1;

    const doubleOption = scheduleTypeOptions.find(s => {
      const name = normalizeText(s.name);
      return name.includes('doble') || name.includes('completa');
    });

    const simpleOption =
      scheduleTypeOptions.find(s => {
        const name = normalizeText(s.name);
        return !name.includes('doble') && !name.includes('completa');
      }) || scheduleTypeOptions[0];

    if (isDouble) {
      return doubleOption?.id || 'doble_jornada';
    }
    return simpleOption?.id || fallbackSchedule || 'jornada_simple';
  };

  // Agregar o quitar un estudiante/concurrente de un grupo/taller directamente desde Organización
  const handleToggleStudentInGroup = async (student, group, turnId = '') => {
    if (!db || !appId || !student?.personId || !group?.id) return;
    setSavingMemberId(student.personId);

    try {
      const currentAssignment = getCurrentAssignment(student);
      const existingPlacements = getAssignmentPlacements(currentAssignment);
      const effectiveTurnId =
        turnId ||
        (Array.isArray(group.turnIds) && group.turnIds[0]) ||
        turnOptions[0]?.id ||
        '';

      const alreadyInGroup = existingPlacements.some(
        p =>
          p.groupId === group.id &&
          (!turnId || p.turnId === effectiveTurnId)
      );

      let nextPlacements = [];
      if (alreadyInGroup) {
        nextPlacements = existingPlacements.filter(
          p =>
            !(
              p.groupId === group.id &&
              (!turnId || p.turnId === effectiveTurnId)
            )
        );
      } else {
        nextPlacements = [
          ...existingPlacements,
          { groupId: group.id, turnId: effectiveTurnId }
        ];
      }

      if (currentAssignment?.id) {
        await closeStudentGroupAssignment(db, appId, currentAssignment.id);
      }

      if (nextPlacements.length > 0) {
        const nextScheduleType = resolveScheduleTypeFromPlacements(
          nextPlacements,
          currentAssignment?.scheduleType
        );

        await createStudentGroupAssignment(db, appId, {
          studentId: student.personId,
          placements: nextPlacements,
          scheduleType: nextScheduleType
        });
      }
    } catch (error) {
      console.error('Error al actualizar integrante del grupo:', error);
      alert(`No se pudo actualizar la asignación: ${error.message}`);
    } finally {
      setSavingMemberId(null);
    }
  };

  useEffect(() => {
    if (!db || !appId) return undefined;

    const unsubs = [
      onSnapshot(
        doc(db, 'artifacts', appId, 'public', 'data', 'config', 'institution'),
        snapshot => {
          setInstitutionConfig(
            normalizeAppConfig(snapshot.exists() ? snapshot.data() : {})
          );
        }
      ),
      onSnapshot(BASE(db, appId, COLLECTIONS.GROUPS), snapshot => {
        setGroups(
          snapshot.docs
            .map(item => ({ id: item.id, ...item.data() }))
            .filter(group => group.active !== false)
            .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
        );
      }),
      onSnapshot(
        BASE(db, appId, COLLECTIONS.STAFF_GROUP_ASSIGNMENTS),
        snapshot => {
          setStaffAssignments(
            snapshot.docs.map(item => ({ id: item.id, ...item.data() }))
          );
        }
      ),
      onSnapshot(
        query(BASE(db, appId, COLLECTIONS.STUDENT_BITACORA), orderBy('date', 'desc')),
        snapshot => {
          setBitacoraEntries(
            snapshot.docs.map(item => ({ id: item.id, ...item.data() }))
          );
        }
      ),
      onSnapshot(
        query(BASE(db, appId, 'group_mural'), orderBy('createdAt', 'desc')),
        snapshot => {
          const messages = snapshot.docs.map(item => ({
            id: item.id,
            ...item.data()
          }));
          const grouped = messages.reduce((acc, message) => {
            const key = message.groupId || message.groupName || 'sin-grupo';
            if (!acc[key]) acc[key] = [];
            acc[key].push(message);
            return acc;
          }, {});
          setGroupMessages(grouped);
        }
      )
    ];

    return () => {
      unsubs.forEach(unsubscribe => {
        if (typeof unsubscribe === 'function') unsubscribe();
      });
    };
  }, [db, appId]);
  const gruposFinales = useMemo(() => {
    const normalizedSearch =
      normalizeText(searchTerm);

    return groups
      .filter(group => {
        if (
          selectedTurnId === 'all'
        ) {
          return true;
        }

        const turnIds =
          Array.isArray(group.turnIds)
            ? group.turnIds
            : group.turnId
            ? [group.turnId]
            : [];

        return turnIds.includes(
          selectedTurnId
        );
      })
      .filter(group => {
        if (!normalizedSearch) {
          return true;
        }

        const searchable = normalizeText(
          [
            group.name,
            group.classroom,
            group.levelId,
            group.sectionId
          ]
            .filter(Boolean)
            .join(' ')
        );

        return searchable.includes(
          normalizedSearch
        );
      })
      .map(group => {
        const turnIds =
          Array.isArray(group.turnIds)
            ? group.turnIds
            : group.turnId
            ? [group.turnId]
            : [];

        const studentsInGroup =
          students.filter(student => {
            const assignments =
              student.groupAssignments || [];

            return assignments.some(
              assignment => {
                const placements =
                  getAssignmentPlacements(
                    assignment
                  );

                return placements.some(
                  placement => {
                    if (
                      placement.groupId !==
                      group.id
                    ) {
                      return false;
                    }

                    if (
                      selectedTurnId ===
                      'all'
                    ) {
                      return true;
                    }

                    return (
                      placement.turnId ===
                      selectedTurnId
                    );
                  }
                );
              }
            );
          });

        const staffByRole =
          staffAssignments
            .filter(
              item =>
                item.groupId ===
                  group.id &&
                item.status !== 'closed' &&
                !item.validTo
            )
            .map(assignment => {
              const person =
                staffList.find(
                  item =>
                    item.id ===
                    assignment.staffId
                );

              return {
                ...assignment,
                person,
                roleName:
                  getRoleLabel(
                    assignment.roleId
                  ),
                name:
                  person?.fullName ||
                  `${person?.lastName || ''}, ${person?.firstName || ''}`.replace(
                    /^, /,
                    ''
                  ) ||
                  'Sin asignar'
              };
            });

        return {
          ...group,
          turnIds,
          turnLabels:
            turnIds
              .map(getTurnLabel)
              .filter(Boolean),
          enabledRoles:
            normalizeRoles(
              group.enabledRoles
            ),
          students:
            studentsInGroup,
          staffByRole
        };
      });
  }, [
    groups,
    students,
    staffList,
    staffAssignments,
    selectedTurnId,
    searchTerm,
    roleOptions
  ]);

  useEffect(() => {
    if (!notificationGroupId || !gruposFinales.length) return;
    const targetGroup = gruposFinales.find(group => group.id === notificationGroupId);
    if (!targetGroup) return;
    setSelectedGroupDetails(targetGroup);
    onNotificationGroupOpened?.();
  }, [notificationGroupId, gruposFinales, onNotificationGroupOpened]);

  const assignedGroupsForStudent = student => {
    const assignment = getCurrentAssignment(student);
    if (!assignment) return [];

    return getAssignmentPlacements(assignment)
      .map(placement => {
        const group = groups.find(item => item.id === placement.groupId);
        if (!group) return null;

        const groupTurns = Array.isArray(group.turnIds) && group.turnIds.length > 0
          ? group.turnIds
          : group.turnId
          ? [group.turnId]
          : [];

        const effectiveTurnId =
          groupTurns.length === 1
            ? groupTurns[0]
            : placement.turnId && (groupTurns.length === 0 || groupTurns.includes(placement.turnId))
            ? placement.turnId
            : groupTurns[0] || placement.turnId || '';

        const turn =
          turnOptions.find(item => item.id === effectiveTurnId) ||
          turnOptions.find(
            item => normalizeText(item.name) === normalizeText(effectiveTurnId)
          );

        return { group, turn };
      })
      .filter(Boolean);
  };

  const openCreateGroup = () => {
    setStaffSelections({});

    setEditingGroup({
      isNew: true,
      name: '',
      siteId: '',
      levelId: '',
      sectionId: '',
      turnIds:
        turnOptions[0]
          ? [turnOptions[0].id]
          : [],
      scheduleType:
        scheduleTypeOptions[0]?.id ||
        '',
      enabledRoles:
        normalizeRoles([]),
      classroom: '',
      driveLink: '',
      institucionalDrive: ''
    });
  };

  const openEditGroup = async group => {
    setUpdatingGroup(true);

    try {
      const assignments =
        await getStaffGroupAssignmentsForGroup(
          db,
          appId,
          group.id
        );

      const selections = {};

      assignments
        .filter(
          item =>
            item.status !== 'closed' &&
            !item.validTo
        )
        .forEach(item => {
          selections[item.roleId] =
            item.staffId;
        });

      setStaffSelections(
        selections
      );

      setEditingGroup({
        ...group,
        enabledRoles:
          normalizeRoles(
            group.enabledRoles
          ),
        turnIds:
          Array.isArray(group.turnIds)
            ? group.turnIds
            : group.turnId
            ? [group.turnId]
            : []
      });
    } catch (error) {
      console.error(error);
      alert(
        `No se pudo abrir ${groupLabel}: ${error.message}`
      );
    } finally {
      setUpdatingGroup(false);
    }
  };

  const handleUpdateGroup = async event => {
    event.preventDefault();

    if (!editingGroup) return;

    setUpdatingGroup(true);

    try {
      const form =
        new FormData(
          event.currentTarget
        );

      const name = String(
        form.get('groupName') || ''
      ).trim();

      if (!name) {
        throw new Error(
          `El ${groupLabel} necesita un nombre.`
        );
      }

      const turnIds = form.getAll(
        'turnId'
      );

      const enabledRoles =
        normalizeRoles(
          form.getAll('roleId')
        );

      const isSchool =
        institutionMode === 'school';

      const groupData = {
        name,
        siteId:
          String(
            form.get('siteId') ||
              ''
          ).trim() || null,
        levelId: isSchool
          ? String(
              form.get('levelId') ||
                ''
            ).trim() || null
          : null,
        sectionId: isSchool
          ? String(
              form.get('sectionId') ||
                ''
            ).trim() || null
          : null,
        turnIds,
        scheduleType: isSchool
          ? form.get('scheduleType') ||
            null
          : null,
        enabledRoles,
        classroom: String(
          form.get('classroom') || ''
        ).trim(),
        institucionalDrive:
          String(
            form.get(
              'institucionalDrive'
            ) || ''
          ).trim(),
        active: true
      };

      const groupId =
        editingGroup.isNew
          ? await createGroup(
              db,
              appId,
              groupData
            )
          : editingGroup.id;

      if (!editingGroup.isNew) {
        await updateGroup(
          db,
          appId,
          groupId,
          groupData
        );
      }

      const previous = editingGroup.isNew
        ? []
        : await getStaffGroupAssignmentsForGroup(
            db,
            appId,
            groupId
          );

      const activeByRole =
        previous.filter(
          item =>
            item.status !== 'closed' &&
            !item.validTo
        );

      for (const role of roleOptions) {
        const oldAssignment =
          activeByRole.find(
            item =>
              item.roleId === role.id
          );

        const selectedStaffId =
          enabledRoles.includes(
            role.id
          )
            ? staffSelections[
                role.id
              ] || ''
            : '';

        if (
          oldAssignment?.staffId ===
          selectedStaffId
        ) {
          continue;
        }

        if (oldAssignment) {
          await closeStaffGroupAssignment(
            db,
            appId,
            oldAssignment.id
          );
        }

        if (selectedStaffId) {
          await createStaffGroupAssignment(
            db,
            appId,
            {
              staffId:
                selectedStaffId,
              groupId,
              roleId:
                role.id,
              turnIds
            }
          );
        }
      }

      // Si se editó un grupo/taller existente, sincronizar sus nuevos turnos y recalcular jornada en los legajos
      if (!editingGroup.isNew) {
        const newDefaultTurnId = turnIds[0] || '';
        const affectedStudents = students.filter(student => {
          const current = getCurrentAssignment(student);
          return getAssignmentPlacements(current).some(p => p.groupId === groupId);
        });

        for (const student of affectedStudents) {
          const current = getCurrentAssignment(student);
          if (!current?.id) continue;

          const currentPlacements = getAssignmentPlacements(current);
          const updatedPlacements = currentPlacements.map(p => {
            if (p.groupId !== groupId) return p;
            const validTurn =
              turnIds.length === 1
                ? turnIds[0]
                : turnIds.includes(p.turnId)
                ? p.turnId
                : newDefaultTurnId;
            return { ...p, turnId: validTurn };
          });

          const tempTurnsSet = new Set();
          updatedPlacements.forEach(p => {
            if (p.groupId === groupId) {
              if (p.turnId) tempTurnsSet.add(p.turnId);
            } else {
              const otherGrp = groups.find(g => g.id === p.groupId);
              const otherTurns = Array.isArray(otherGrp?.turnIds) ? otherGrp.turnIds : [];
              const t = otherTurns.length === 1 ? otherTurns[0] : p.turnId || otherTurns[0];
              if (t) tempTurnsSet.add(t);
            }
          });

          const doubleOpt = scheduleTypeOptions.find(s => {
            const n = normalizeText(s.name);
            return n.includes('doble') || n.includes('completa');
          });
          const simpleOpt =
            scheduleTypeOptions.find(s => {
              const n = normalizeText(s.name);
              return !n.includes('doble') && !n.includes('completa');
            }) || scheduleTypeOptions[0];

          const nextScheduleType =
            tempTurnsSet.size > 1
              ? doubleOpt?.id || 'doble_jornada'
              : simpleOpt?.id || current.scheduleType || 'jornada_simple';

          await updateDoc(
            DOC(db, appId, COLLECTIONS.STUDENT_GROUP_ASSIGNMENTS, current.id),
            {
              placements: updatedPlacements,
              turnIds: [...tempTurnsSet],
              scheduleType: nextScheduleType,
              updatedAt: serverTimestamp()
            }
          );
        }
      }

      setEditingGroup(null);
      setStaffSelections({});
    } catch (error) {
      console.error(error);
      alert(
        `No se pudo guardar ${groupLabel}: ${error.message}`
      );
    } finally {
      setUpdatingGroup(false);
    }
  };

  const saveBitacoraEntry = async (
    student,
    type,
    severity,
    text
  ) => {
    if (!student?.personId) return;

    const cleanText =
      String(text || type || '')
        .trim();

    if (!cleanText) return;

    setSavingIncident(true);

    try {
      const entry = {
        studentId:
          student.personId,
        date:
          new Date().toISOString(),
        type:
          type || 'Registro',
        severity:
          severity || 'medium',
        text: cleanText,
        author:
          user?.fullName ||
          user?.firstName ||
          'Usuario',
        authorId:
          user?.id || null,
        createdAt:
          serverTimestamp()
      };

      await addDoc(
        BASE(
          db,
          appId,
          COLLECTIONS.STUDENT_BITACORA
        ),
        entry
      );

      // El ausentismo queda registrado únicamente en la bitácora.
      // Ya no se generan automáticamente casos en módulos retirados.
    } catch (error) {
      console.error(
        'Error guardando Bitácora:',
        error
      );
      alert(
        `No se pudo guardar la bitácora: ${error.message}`
      );
      throw error;
    } finally {
      setSavingIncident(false);
    }
  };

  const handleQuickIncident = async incident => {
    const activeStudent =
      students.find(
        item =>
          item.id ===
          showBitacoraModal?.id
      ) || showBitacoraModal;

    if (!activeStudent) return;

    try {
      await saveBitacoraEntry(
        activeStudent,
        incident.label,
        incident.severity,
        incident.label
      );

      setNewNote('');
      setIsWriting(false);
    } catch {
      // El error ya fue informado.
    }
  };

  const handleSaveWrittenNote = async () => {
    const cleanText = newNote.trim();

    if (!cleanText) return;

    const activeStudent =
      students.find(
        item =>
          item.id ===
          showBitacoraModal?.id
      ) || showBitacoraModal;

    try {
      await saveBitacoraEntry(
        activeStudent,
        'Nota',
        'medium',
        cleanText
      );

      setNewNote('');
      setIsWriting(false);
    } catch {
      // El error ya fue informado.
    }
  };

  const handleDeleteBitacora = async entry => {
    if (!entry?.id) return;

    const confirmed = window.confirm(
      '¿Querés eliminar este registro de la bitácora?'
    );

    if (!confirmed) return;

    try {
      await deleteDoc(
        DOC(
          db,
          appId,
          COLLECTIONS.STUDENT_BITACORA,
          entry.id
        )
      );
    } catch (error) {
      console.error(error);
      alert(
        `No se pudo eliminar el registro: ${error.message}`
      );
    }
  };

  const handleStartEditBitacora = entry => {
    setEditingBitacoraEntry(entry);
    setEditingBitacoraText(
      entry.text || ''
    );
  };

  const handleSaveEditBitacora = async () => {
    const cleanText =
      editingBitacoraText.trim();

    if (
      !editingBitacoraEntry?.id ||
      !cleanText
    ) {
      return;
    }

    try {
      await updateDoc(
        DOC(
          db,
          appId,
          COLLECTIONS.STUDENT_BITACORA,
          editingBitacoraEntry.id
        ),
        {
          text: cleanText,
          updatedAt:
            serverTimestamp(),
          editedBy:
            user?.id || null
        }
      );

      setEditingBitacoraEntry(null);
      setEditingBitacoraText('');
    } catch (error) {
      console.error(error);
      alert(
        `No se pudo editar el registro: ${error.message}`
      );
    }
  };

  const handleAddGroupComment = async (event, group) => {
    event.preventDefault();
    // Guardar la referencia antes del await: React limpia currentTarget al terminar el evento.
    const form = event.currentTarget;
    const text = String(form?.elements?.comment?.value || '').trim();
    if (!text || !group?.id || !db || !appId) return;

    try {
      await addDoc(BASE(db, appId, 'group_mural'), {
        groupId: group.id,
        groupName: group.name || 'Grupo',
        text,
        author: user?.fullName || user?.firstName || 'Usuario',
        authorId: user?.id || null,
        createdAt: serverTimestamp()
      });

      form.reset();

      // Notificar al personal actualmente asignado al grupo y al equipo directivo.
      // Los estudiantes/concurrentes no se consultan ni se incluyen.
      try {
        const recipients = new Set();
        const activeAssignments = staffAssignments.filter(assignment =>
          assignment.groupId === group.id &&
          assignment.status !== 'closed' &&
          !assignment.validTo
        );

        // Primero agregamos los vínculos directos que ya están en Personal.
        activeAssignments.forEach(assignment => {
          const staffMember = staffList.find(person => person.id === assignment.staffId);
          const linkedUserId = staffMember?.userId || assignment.userId;
          if (linkedUserId && linkedUserId !== user?.id) recipients.add(linkedUserId);
        });

        try {
          const usersSnapshot = await getDocs(BASE(db, appId, 'users'));
          const users = usersSnapshot.docs.map(userDoc => ({ id: userDoc.id, ...userDoc.data() }));

          // Compatibilidad con cuentas vinculadas mediante legajoId (modelo anterior).
          activeAssignments.forEach(assignment => {
            const staffMember = staffList.find(person => person.id === assignment.staffId);
            if (!staffMember || staffMember.userId) return;
            const legacyLinkedUser = users.find(profile => profile.legajoId === staffMember.id);
            if (legacyLinkedUser?.id && legacyLinkedUser.id !== user?.id) recipients.add(legacyLinkedUser.id);
          });

          users.forEach(profile => {
            const role = profile.role || profile.rol || '';
            const isInstitutionalManagement =
              ['admin', 'super-admin'].includes(String(profile.rol || '').toLowerCase()) ||
              canAccessModule(institutionConfig, role, 'admin') ||
              canAccessModule(institutionConfig, role, 'personal');

            if (isInstitutionalManagement && profile.id !== user?.id) recipients.add(profile.id);
          });
        } catch (usersError) {
          // Aunque no se pueda consultar el listado general de usuarios,
          // se notificará igualmente al personal con vínculo directo al grupo.
          console.warn('No se pudo resolver el equipo directivo para las notificaciones:', usersError);
        }

        await Promise.all([...recipients].map(toUserId =>
          addDoc(BASE(db, appId, 'notifications'), {
            toUserId,
            title: `Nueva novedad en ${group.name || 'un grupo'}`,
            message: `${user?.fullName || user?.firstName || 'Un integrante'}: ${text}`,
            type: 'group_mural',
            targetTab: 'groups',
            groupId: group.id,
            groupName: group.name || 'Grupo',
            fromUserId: user?.id || null,
            read: false,
            createdAt: serverTimestamp()
          })
        ));
      } catch (notificationError) {
        // El comentario ya quedó publicado: un fallo al notificar no debe
        // presentarse como si hubiera fallado la publicación.
        console.error('El comentario se publicó, pero no se pudieron generar las notificaciones:', notificationError);
      }
    } catch (error) {
      console.error(error);
      alert(`No se pudo publicar la novedad: ${error.message}`);
    }
  };

  const openFullLegajo = student => {
    if (
      typeof onSelectStudent ===
      'function'
    ) {
      onSelectStudent(
        student.personId ||
          student.id
      );
    }

    if (
      typeof setActiveTab ===
      'function'
    ) {
      setActiveTab('matricula');
    }

    setSelectedStudent(null);
  };

  const printBitacora = (
    student,
    entries
  ) => {
    const institutionName =
      institutionConfig?.institutionName ||
      'Mi Institución';

    const logoUrl =
      institutionConfig?.logoUrl ||
      '';

    const address = [
      institutionConfig?.address,
      institutionConfig?.city,
      institutionConfig?.province
    ]
      .filter(Boolean)
      .join(' · ');

    const contact = [
      institutionConfig?.phone,
      institutionConfig?.email,
      institutionConfig?.website
    ]
      .filter(Boolean)
      .join(' · ');

    const sorted =
      [...(entries || [])].sort(
        (a, b) =>
          new Date(b.date || 0) -
          new Date(a.date || 0)
      );

    const printWindow = window.open(
      '',
      '_blank',
      'width=1000,height=900'
    );

    if (!printWindow) {
      alert(
        'El navegador bloqueó la ventana de impresión.'
      );
      return;
    }

    const photoHtml = student.photoUrl
      ? `<img class="photo" src="${escapeHtml(student.photoUrl)}" />`
      : `<div class="photo initials">${escapeHtml((student.firstName || '?').charAt(0).toUpperCase())}</div>`;

    const entriesHtml =
      sorted.length === 0
        ? `<div class="empty">No hay registros en la bitácora.</div>`
        : sorted
            .map(entry => {
              const severityClass =
                entry.severity ||
                'medium';

              return `
                <div class="entry ${escapeHtml(severityClass)}">
                  <div class="entry-top">
                    <span class="entry-type">${escapeHtml(entry.type || 'Registro')}</span>
                    <span class="entry-date">${escapeHtml(formatDateTime(entry.date))}</span>
                  </div>
                  <div class="entry-text">${escapeHtml(entry.text || '')}</div>
                  <div class="entry-author">Registrado por: ${escapeHtml(entry.author || 'Usuario')}</div>
                </div>
              `;
            })
            .join('');

    printWindow.document.write(`
      <!doctype html>
      <html lang="es">
        <head>
          <meta charset="UTF-8" />
          <title>Bitácora Express - ${escapeHtml(student.lastName)}, ${escapeHtml(student.firstName)}</title>
          <style>
            @page { size: A4 portrait; margin: 10mm; }
            * { box-sizing: border-box; }
            body {
              margin: 0;
              font-family: Arial, Helvetica, sans-serif;
              color: ${brandText};
              background: #ffffff;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            .header {
              display: flex;
              justify-content: space-between;
              gap: 20px;
              align-items: center;
              padding: 18px 20px;
              border-radius: 18px;
              background: ${brandPrimarySoft};
              border: 1px solid ${colorWithAlpha(brandPrimary, 0.28)};
              margin-bottom: 18px;
            }
            .brand {
              font-size: 9px;
              font-weight: 900;
              text-transform: uppercase;
              letter-spacing: 1.6px;
              color: ${brandPrimary};
              margin-bottom: 7px;
            }
            .student-name {
              margin: 0;
              font-size: 22px;
              font-weight: 900;
              text-transform: uppercase;
            }
            .student-meta {
              margin-top: 8px;
              font-size: 10px;
              font-weight: 700;
              color: #64748b;
              line-height: 1.6;
            }
            .photo {
              width: 78px;
              height: 78px;
              border-radius: 18px;
              object-fit: cover;
              border: 3px solid #ffffff;
              box-shadow: 0 4px 16px rgba(15, 23, 42, .12);
              flex: 0 0 auto;
            }
            .initials {
              display: flex;
              align-items: center;
              justify-content: center;
              background: ${brandPrimarySoft};
              color: ${brandPrimary};
              font-size: 28px;
              font-weight: 900;
            }
            .title {
              font-size: 13px;
              font-weight: 900;
              text-transform: uppercase;
              letter-spacing: 1px;
              margin: 20px 0 10px;
              color: ${brandSecondary};
            }
            .entry {
              border: 1px solid #e2e8f0;
              border-left: 6px solid #cbd5e1;
              border-radius: 14px;
              padding: 12px 14px;
              margin-bottom: 10px;
              page-break-inside: avoid;
              background: #f8fafc;
            }
            .entry.positive {
              border-left-color: #10b981;
              background: #ecfdf5;
            }
            .entry.medium {
              border-left-color: #f59e0b;
              background: #fffbeb;
            }
            .entry.high {
              border-left-color: #ef4444;
              background: #fef2f2;
            }
            .entry-top {
              display: flex;
              justify-content: space-between;
              gap: 15px;
              margin-bottom: 8px;
            }
            .entry-type {
              font-size: 9px;
              font-weight: 900;
              text-transform: uppercase;
              letter-spacing: .8px;
            }
            .entry-date {
              font-size: 9px;
              font-weight: 700;
              color: #64748b;
              white-space: nowrap;
            }
            .entry-text {
              font-size: 12px;
              line-height: 1.5;
              font-weight: 700;
            }
            .entry-author {
              margin-top: 8px;
              padding-top: 7px;
              border-top: 1px solid rgba(148, 163, 184, .25);
              font-size: 8px;
              color: #64748b;
              font-weight: 800;
              text-transform: uppercase;
            }
            .empty {
              padding: 25px;
              text-align: center;
              border: 1px dashed #cbd5e1;
              border-radius: 14px;
              color: #94a3b8;
              font-size: 11px;
              font-style: italic;
            }
            .footer {
              margin-top: 24px;
              padding-top: 10px;
              border-top: 1px dashed #cbd5e1;
              font-size: 8px;
              color: #94a3b8;
              text-align: center;
              line-height: 1.6;
            }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <div class="brand">${escapeHtml(institutionName)} · Bitácora Express</div>
              <h1 class="student-name">${escapeHtml(student.lastName || '')}, ${escapeHtml(student.firstName || '')}</h1>
              <div class="student-meta">
                DNI: ${escapeHtml(student.dni || '-')}
                · Edad: ${escapeHtml(calculateAge(student.birthDate) ?? '-')}
                · Nacimiento: ${escapeHtml(formatDate(student.birthDate) || '-')}
                ${address ? `<br />${escapeHtml(address)}` : ''}
                ${contact ? `<br />${escapeHtml(contact)}` : ''}
              </div>
            </div>
            ${photoHtml}
          </div>

          <div class="title">Registros</div>
          ${entriesHtml}

          <div class="footer">
            ${escapeHtml(institutionName)}
            ${address ? ` · ${escapeHtml(address)}` : ''}
            ${contact ? ` · ${escapeHtml(contact)}` : ''}
            <br />Generado el ${escapeHtml(new Date().toLocaleDateString('es-AR'))}
          </div>

          <script>
            window.addEventListener('load', function() {
              setTimeout(function() { window.print(); }, 300);
            });
          </script>
        </body>
      </html>
    `);

    printWindow.document.close();
  };

  const printGroups = groupsList => {
    const safeGroups = Array.isArray(groupsList) ? groupsList : [];
    const title =
      institutionMode === 'day_center'
        ? 'Listado de talleres y concurrentes'
        : institutionMode === 'clinic'
        ? 'Organización de espacios y pacientes'
        : 'Listado de grupos y estudiantes';

    const personPluralLabel =
      personLabelPlural.charAt(0).toUpperCase() +
      personLabelPlural.slice(1);

    const institutionName =
      institutionConfig?.institutionShortName ||
      institutionConfig?.institutionName ||
      'Mi Institución';
    const logoUrl = institutionConfig?.logoUrl || '';
    const institutionAddress = [
      institutionConfig?.address,
      institutionConfig?.city,
      institutionConfig?.province
    ].filter(Boolean).join(' · ');
    const institutionContact = [
      institutionConfig?.phone,
      institutionConfig?.email,
      institutionConfig?.website
    ].filter(Boolean).join(' · ');
    const printedAt = new Date().toLocaleString('es-AR', {
      dateStyle: 'short',
      timeStyle: 'short'
    });

    const institutionHeader = `
      <div class="institution-header">
        ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" class="institution-logo" alt="Logo institucional" />` : ''}
        <div class="institution-info">
          <div class="institution-name">${escapeHtml(institutionName)}</div>
          ${institutionAddress ? `<div class="institution-meta">${escapeHtml(institutionAddress)}</div>` : ''}
          ${institutionContact ? `<div class="institution-meta">${escapeHtml(institutionContact)}</div>` : ''}
          <div class="institution-printed">Impreso el ${escapeHtml(printedAt)}</div>
        </div>
      </div>
    `;

    const printWindow = window.open(
      '',
      '_blank',
      'width=1200,height=900'
    );

    if (!printWindow) {
      alert('El navegador bloqueó la ventana de impresión.');
      return;
    }

    // Cada columna se genera solamente cuando fue seleccionada en las opciones.
    const columnDefinitions = [
      {
        key: 'photo',
        label: 'Foto',
        render: person => person.photoUrl
          ? `<img src="${escapeHtml(person.photoUrl)}" class="person-photo" alt="Foto de ${escapeHtml(person.firstName || '')}" />`
          : `<div class="person-photo initials">${escapeHtml((person.firstName || '?').charAt(0).toUpperCase())}</div>`
      },
      {
        key: 'fullName',
        label: 'Nombre y apellido',
        render: person => `<strong>${escapeHtml([person.lastName, person.firstName].filter(Boolean).join(', ') || person.fullName || '-')}</strong>`
      },
      {
        key: 'dni',
        label: 'DNI',
        render: person => escapeHtml(person.dni || '-')
      },
      {
        key: 'age',
        label: 'Edad',
        render: person => {
          const age = calculateAge(person.birthDate);
          return escapeHtml(age != null && age >= 0 ? `${age} años` : '-');
        }
      },
      {
        key: 'birthDate',
        label: 'Fecha de nacimiento',
        render: person => escapeHtml(formatDate(person.birthDate) || '-')
      },
      {
        key: 'level',
        label: 'Nivel / trayectoria',
        render: person => escapeHtml(person.level || person.levelName || '-')
      },
      {
        key: 'healthInsurance',
        label: 'Obra social',
        render: person => escapeHtml(person.healthInsurance || '-')
      },
      {
        key: 'address',
        label: 'Domicilio',
        render: person => escapeHtml([person.address, person.city].filter(Boolean).join(' · ') || '-')
      },
      {
        key: 'phoneEmail',
        label: 'Teléfono / correo',
        render: person => escapeHtml([person.phone, person.email].filter(Boolean).join(' · ') || '-')
      },
      {
        key: 'familyContacts',
        label: 'Referentes familiares',
        render: person => {
          const details = [];
          if (person.motherName || person.motherContact) {
            details.push(`Madre: ${[person.motherName, person.motherContact].filter(Boolean).join(' · ') || '-'}`);
          }
          if (person.fatherName || person.fatherContact) {
            details.push(`Padre: ${[person.fatherName, person.fatherContact].filter(Boolean).join(' · ') || '-'}`);
          }
          return details.length
            ? details.map(item => escapeHtml(item)).join('<br />')
            : '-';
        }
      },
      {
        key: 'emergencyContact',
        label: 'Contacto de emergencia',
        render: person => escapeHtml(person.emergencyContact || '-')
      },
      {
        key: 'cud',
        label: 'CUD',
        render: person => {
          const number = person.cudNumber || '';
          const expiration = person.cudExpiration ? formatDate(person.cudExpiration) : '';
          const value = [number ? `N.º ${number}` : '', expiration ? `Vence: ${expiration}` : ''].filter(Boolean).join(' · ');
          return escapeHtml(value || '-');
        }
      }
    ];

    const selectedColumns = columnDefinitions.filter(column => printFields?.[column.key]);

    if (printMode !== 'staff' && selectedColumns.length === 0) {
      alert('Seleccioná al menos un dato para incluir en el listado.');
      return;
    }

    const columnHeaders = selectedColumns
      .map(column => `<th>${escapeHtml(column.label)}</th>`)
      .join('');

    const pages = safeGroups
      .map(group => {
        const groupStudents = Array.isArray(group.students) ? group.students : [];
        const team = group.staffByRole
          ?.map(item => `${item.roleName}: ${item.name}`)
          .join(' · ') || 'Sin personal asignado';

        const peopleRows = [...groupStudents]
          .sort((a, b) => (a.lastName || '').localeCompare(b.lastName || '', 'es'))
          .map((person, index) => {
            const cells = selectedColumns
              .map(column => {
                const className = column.key === 'photo' ? ' class="center photo-cell"' : '';
                return `<td${className}>${column.render(person)}</td>`;
              })
              .join('');

            return `
              <tr>
                <td class="center row-number">${index + 1}</td>
                ${cells}
              </tr>
            `;
          })
          .join('');

        return `
          <section class="group-page">
            ${institutionHeader}
            <div class="group-header">
              <div class="group-heading">
                <div class="eyebrow">${escapeHtml(groupLabelPlural)}</div>
                <h2>${escapeHtml(group.name || '')}</h2>
                <div class="meta">
                  ${group.turnLabels?.length ? escapeHtml(group.turnLabels.join(' · ')) : ''}
                  ${group.levelId && institutionMode === 'school' ? ` · ${escapeHtml(group.levelId)}` : ''}
                  ${group.sectionId && institutionMode === 'school' ? ` · ${escapeHtml(group.sectionId)}` : ''}
                  ${group.classroom ? ` · ${escapeHtml(group.classroom)}` : ''}
                </div>
              </div>
              <div class="count">
                <strong>${groupStudents.length}</strong>
                <span>${escapeHtml(personPluralLabel)}</span>
              </div>
            </div>

            <div class="team"><strong>Equipo:</strong> ${escapeHtml(team)}</div>

            <table>
              <thead>
                <tr>
                  <th class="row-number">#</th>
                  ${columnHeaders}
                </tr>
              </thead>
              <tbody>
                ${peopleRows || `<tr><td colspan="${selectedColumns.length + 1}" class="empty">Sin ${escapeHtml(personLabelPlural)} asignados.</td></tr>`}
              </tbody>
            </table>
          </section>
        `;
      })
      .join('');

    const staffRows = safeGroups
      .map(group => {
        const team = group.staffByRole
          ?.map(item => `${item.roleName}: ${item.name}`)
          .join(' · ') || '-';

        return `
          <tr>
            <td><strong>${escapeHtml(group.name || '-')}</strong></td>
            <td>${escapeHtml(team)}</td>
            <td>${escapeHtml(group.turnLabels?.join(' · ') || '-')}</td>
            <td>${escapeHtml(group.classroom || '-')}</td>
          </tr>
        `;
      })
      .join('');

    const content = printMode === 'staff'
      ? `
          ${institutionHeader}
          <h1>${escapeHtml(title)}</h1>
          <table>
            <thead>
              <tr>
                <th>${escapeHtml(groupLabel)}</th>
                <th>Equipo</th>
                <th>Turnos</th>
                <th>Espacio</th>
              </tr>
            </thead>
            <tbody>${staffRows || `<tr><td colspan="4" class="empty">No hay equipos asignados.</td></tr>`}</tbody>
          </table>
        `
      : pages;

    printWindow.document.write(`
      <!doctype html>
      <html lang="es">
        <head>
          <meta charset="UTF-8" />
          <title>${escapeHtml(title)}</title>
          <style>
            @page { size: A4 landscape; margin: 8mm; }
            * { box-sizing: border-box; }
            body { font-family: Arial, Helvetica, sans-serif; margin: 0; color: ${brandText}; background: #ffffff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            .institution-header { display: flex; align-items: center; gap: 12px; padding: 9px 12px; margin-bottom: 10px; border: 1px solid ${colorWithAlpha(brandPrimary, 0.25)}; border-radius: 12px; background: linear-gradient(135deg, ${brandPrimarySoft}, ${brandSecondarySoft}); }
            .institution-logo { width: 50px; height: 44px; object-fit: contain; flex: 0 0 auto; padding: 3px; border-radius: 7px; background: #ffffff; }
            .institution-info { min-width: 0; flex: 1; }
            .institution-name { color: ${brandPrimary}; font-size: 12px; font-weight: 900; text-transform: uppercase; letter-spacing: .04em; }
            .institution-meta { margin-top: 2px; color: ${brandText}; font-size: 7.5px; line-height: 1.3; overflow-wrap: anywhere; }
            .institution-printed { margin-top: 3px; color: ${brandText}; opacity: .65; font-size: 7px; font-weight: 700; }
            h1 { font-size: 20px; margin: 0 0 12px; color: ${brandPrimary}; text-transform: uppercase; }
            .group-page { page-break-after: always; break-after: page; }
            .group-page:last-child { page-break-after: auto; break-after: auto; }
            .group-header { display: flex; justify-content: space-between; gap: 16px; align-items: center; border: 1px solid ${colorWithAlpha(brandPrimary, 0.28)}; background: linear-gradient(135deg, ${brandPrimarySoft}, ${brandSecondarySoft}); border-radius: 16px; padding: 14px 16px; margin-bottom: 10px; }
            .group-heading { min-width: 0; flex: 1; }
            .eyebrow { font-size: 8px; font-weight: 900; text-transform: uppercase; letter-spacing: 1.4px; color: ${brandPrimary}; margin-bottom: 4px; }
            h2 { margin: 0; font-size: 18px; text-transform: uppercase; color: ${brandText}; overflow-wrap: anywhere; }
            .meta { margin-top: 4px; color: ${colorWithAlpha(brandText, 0.72)}; font-size: 9px; font-weight: 700; overflow-wrap: anywhere; }
            .count { min-width: 100px; max-width: 135px; min-height: 62px; height: auto; padding: 8px 12px; flex: 0 0 auto; border-radius: 16px; background: #ffffff; border: 1px solid ${colorWithAlpha(brandPrimary, 0.25)}; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; color: ${brandPrimary}; }
            .count strong { font-size: 20px; line-height: 1.1; font-weight: 900; }
            .count span { display: block; max-width: 110px; margin-top: 3px; font-size: 7px; line-height: 1.15; text-transform: uppercase; letter-spacing: .45px; color: ${colorWithAlpha(brandText, 0.65)}; white-space: normal; overflow-wrap: anywhere; word-break: normal; text-align: center; }
            .team { margin-bottom: 10px; padding: 8px 10px; border: 1px solid ${colorWithAlpha(brandSecondary, 0.24)}; border-radius: 10px; background: ${brandBackground}; color: ${brandText}; font-size: 9px; line-height: 1.4; overflow-wrap: anywhere; }
            table { width: 100%; border-collapse: collapse; table-layout: auto; font-size: 8.5px; }
            th { background: ${brandPrimary}; color: #ffffff; text-transform: uppercase; padding: 7px 6px; text-align: left; font-size: 7px; line-height: 1.2; }
            td { border: 1px solid ${colorWithAlpha(brandPrimary, 0.18)}; padding: 6px; vertical-align: middle; line-height: 1.35; overflow-wrap: anywhere; word-break: break-word; }
            .center { text-align: center; }
            .row-number { width: 28px; text-align: center; }
            .photo-cell { width: 52px; }
            .person-photo { width: 34px; height: 34px; object-fit: cover; border-radius: 8px; display: block; margin: 0 auto; }
            .initials { background: ${brandPrimarySoft}; color: ${brandPrimary}; font-weight: 900; display: flex; align-items: center; justify-content: center; }
            .empty { text-align: center; color: ${colorWithAlpha(brandText, 0.55)}; padding: 16px; font-style: italic; }
            @media print { .group-page { page-break-after: always; } .group-page:last-child { page-break-after: auto; } }
          </style>
        </head>
        <body>
          ${content}
          <script>
            window.addEventListener('load', function() {
              setTimeout(function() { window.print(); }, 400);
            });
          </script>
        </body>
      </html>
    `);

    printWindow.document.close();
  };
  const currentBitacoraStudent =
    students.find(
      item =>
        item.id ===
        showBitacoraModal?.id
    ) ||
    showBitacoraModal;

  const currentBitacoraEntries =
    bitacoraEntries.filter(
      entry =>
        entry.studentId ===
        currentBitacoraStudent?.personId
    );

  const detailGroups = selectedGroupDetails
    ? assignedGroupsForStudent
    : [];

  const groupMessagesForSelected =
    selectedGroupDetails
      ? (
          groupMessages[
            selectedGroupDetails.id
          ] ||
          groupMessages[
            selectedGroupDetails.name
          ] ||
          []
        )
      : [];

  const sortedGroupMessages =
    [...groupMessagesForSelected].sort(
      (a, b) => {
        const aDate =
          a.createdAt?.seconds
            ? a.createdAt.seconds * 1000
            : new Date(
                a.createdAt || 0
              ).getTime();
        const bDate =
          b.createdAt?.seconds
            ? b.createdAt.seconds * 1000
            : new Date(
                b.createdAt || 0
              ).getTime();

        return aDate - bDate;
      }
    );

  return (
    <div
      className="flex flex-col h-full animate-in fade-in relative overflow-hidden"
      style={{ backgroundColor: brandBackground, color: brandText }}
    >

      {/* ==========================================
          CABECERA
      =========================================== */}

      <div className="bg-white p-4 shadow-sm z-20 shrink-0">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 px-1">

          <div>
            <div className="flex items-center gap-2">
              <div
                className="w-10 h-10 rounded-2xl flex items-center justify-center"
                style={{ backgroundColor: brandPrimarySoft, color: brandPrimary }}
              >
                <Grid size={20} />
              </div>

              <div>
                <h2 className="text-2xl font-black uppercase italic leading-none" style={{ color: brandPrimary }}>
                  Organización
                </h2>

                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">
                  {institutionMode === 'day_center'
                    ? 'Talleres y participación institucional'
                    : institutionMode === 'clinic'
                    ? 'Espacios y equipos de atención'
                    : 'Grupos y organización institucional'}
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isManagement && (
              <button
                type="button"
                onClick={openCreateGroup}
                className="text-white px-4 py-2.5 rounded-xl hover:brightness-95 transition shadow-sm flex items-center gap-2 font-black text-xs"
                style={{ backgroundColor: brandPrimary }}
              >
                <Plus size={16} />
                Nuevo {institutionMode === 'day_center' ? 'taller' : 'grupo'}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setGroupsToPrint(
                  gruposFinales
                );
                setPrintMode('students');
                setShowPrintOptions(
                  true
                );
              }}
              className="p-2.5 rounded-xl transition shadow-sm hover:brightness-95"
              style={{ backgroundColor: brandPrimarySoft, color: brandPrimary }}
              title="Imprimir"
            >
              <Printer size={22} />
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-col lg:flex-row gap-3">

          <div className="relative flex-1">
            <Search
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />

            <input
              value={searchTerm}
              onChange={event =>
                setSearchTerm(
                  event.target.value
                )
              }
              placeholder={`Buscar ${groupLabelPlural}...`}
              className="w-full pl-10 pr-4 py-3 rounded-xl bg-white border outline-none text-sm font-semibold"
              style={{ borderColor: colorWithAlpha(brandPrimary, 0.25), color: brandText, '--tw-ring-color': colorWithAlpha(brandPrimary, 0.25) }}
            />
          </div>

          {turnOptions.length > 0 && (
            <div
              className="flex items-center gap-1 p-1 rounded-2xl overflow-x-auto no-scrollbar"
              style={{ backgroundColor: colorWithAlpha(brandPrimary, 0.07) }}
            >
              <button
                type="button"
                onClick={() =>
                  setSelectedTurnId(
                    'all'
                  )
                }
                className={`px-3 py-2 rounded-xl text-[10px] font-black uppercase whitespace-nowrap ${
                  selectedTurnId ===
                  'all'
                    ? 'bg-white shadow-sm'
                    : 'text-slate-400'
                }`}
              >
                Todos
              </button>

              {turnOptions.map(
                turnOption => (
                  <button
                    type="button"
                    key={turnOption.id}
                    onClick={() =>
                      setSelectedTurnId(
                        turnOption.id
                      )
                    }
                    className={`px-3 py-2 rounded-xl text-[10px] font-black uppercase whitespace-nowrap ${
                      selectedTurnId ===
                      turnOption.id
                        ? 'bg-white shadow-sm'
                        : 'text-slate-400'
                    }`}
                  >
                    {turnOption.name}
                  </button>
                )
              )}
            </div>
          )}
        </div>
      </div>

      {/* ==========================================
          LISTADO COMPACTO DE GRUPOS / TALLERES
      =========================================== */}

      <div className="flex-1 min-h-0 overflow-y-auto" style={{ backgroundColor: brandBackground }}>
        <div className="mx-auto max-w-[1800px] p-3 sm:p-4 md:p-5">
          {gruposFinales.length === 0 ? (
            <div className="flex min-h-[340px] items-center justify-center">
              <div className="w-full max-w-xl rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm sm:p-10">
                <div
                  className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl"
                  style={{ backgroundColor: brandPrimarySoft, color: brandPrimary }}
                >
                  <UsersRound size={30} />
                </div>
                <p className="text-[10px] font-black uppercase tracking-[0.18em]" style={{ color: brandPrimary }}>Organización institucional</p>
                <h3 className="mt-2 text-xl font-black text-slate-900 sm:text-2xl">Todavía no hay {groupLabelPlural}</h3>
                <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-slate-500">Creá la estructura de la institución y después asigná a las personas desde sus legajos.</p>
                {isManagement && (
                  <button
                    type="button"
                    onClick={openCreateGroup}
                    className="mt-6 inline-flex items-center gap-2 rounded-xl px-5 py-3 text-xs font-black text-white shadow-sm transition hover:brightness-95"
                    style={{ backgroundColor: brandPrimary }}
                  >
                    <Plus size={16} />
                    Crear primer {institutionMode === 'day_center' ? 'taller' : 'grupo'}
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {gruposFinales.map(group => {
                const personCount = group.students.length;
                const assignedStaff = group.staffByRole?.filter(
                  item => item.name && item.name !== 'Sin asignar'
                ) || [];
                const teamCount = assignedStaff.length;
                const details = [
                  institutionMode === 'school' ? group.levelId : '',
                  institutionMode === 'school' ? group.sectionId : '',
                  group.classroom
                ].filter(Boolean).join(' · ');
                const teamSummary = assignedStaff
                  .map(item => `${item.roleName}: ${item.name}`)
                  .join(' · ');

                return (
                  <article
                    key={group.id}
                    className="group min-w-0 overflow-hidden rounded-2xl border bg-white shadow-sm transition duration-150 hover:-translate-y-0.5 hover:shadow-md"
                    style={{ borderColor: colorWithAlpha(brandPrimary, 0.24) }}
                  >
                    <div className="p-3 sm:p-3.5">
                      <div className="flex items-start gap-2.5">
                        <button
                          type="button"
                          onClick={() => setSelectedGroupDetails(group)}
                          className="flex min-w-0 flex-1 items-start gap-2.5 rounded-xl text-left focus:outline-none focus:ring-2 focus:ring-offset-2"
                          style={{ '--tw-ring-color': colorWithAlpha(brandPrimary, 0.38) }}
                          aria-label={`Ver detalle de ${group.name}`}
                        >
                          <span
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                            style={{ backgroundColor: brandPrimarySoft, color: brandPrimary }}
                          >
                            <UsersRound size={19} />
                          </span>
                          <span className="min-w-0 flex-1 pt-0.5">
                            <span className="block truncate text-sm font-black sm:text-base" style={{ color: brandText }}>{group.name}</span>
                            <span className="mt-1 flex flex-wrap gap-1">
                              {(group.turnLabels || []).map(label => (
                                <span
                                  key={label}
                                  className="inline-flex rounded-full border px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wide"
                                  style={{ borderColor: colorWithAlpha(brandSecondary, 0.28), backgroundColor: brandSecondarySoft, color: brandSecondary }}
                                >
                                  {label}
                                </span>
                              ))}
                              {institutionMode === 'school' && group.scheduleType && (
                                <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-slate-500">
                                  {getScheduleTypeLabel(group.scheduleType)}
                                </span>
                              )}
                            </span>
                          </span>
                          <ChevronRight size={16} className="mt-2 shrink-0 transition group-hover:translate-x-0.5" style={{ color: brandSecondary }} />
                        </button>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setGroupsToPrint([group]);
                              setPrintMode('students');
                              setShowPrintOptions(true);
                            }}
                            className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                            title={`Imprimir ${groupLabel}`}
                            aria-label={`Imprimir ${group.name}`}
                          >
                            <Printer size={15} />
                          </button>
                          {isManagement && (
                            <button
                              type="button"
                              onClick={() => openEditGroup(group)}
                              className="rounded-lg p-2 transition hover:brightness-95"
                              style={{ backgroundColor: brandSecondarySoft, color: brandSecondary }}
                              title={`Editar ${groupLabel}`}
                              aria-label={`Editar ${group.name}`}
                            >
                              <Edit3 size={15} />
                            </button>
                          )}
                        </div>
                      </div>

                      {details && (
                        <p className="ml-[50px] mt-1 truncate text-[10px] font-semibold text-slate-400" title={details}>
                          {details}
                        </p>
                      )}

                      <button
                        type="button"
                        onClick={() => setSelectedGroupDetails(group)}
                        className="mt-3 flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition hover:brightness-[0.98] focus:outline-none focus:ring-2"
                        style={{ backgroundColor: colorWithAlpha(brandPrimary, 0.045), borderColor: colorWithAlpha(brandPrimary, 0.14), '--tw-ring-color': colorWithAlpha(brandPrimary, 0.28) }}
                        aria-label={`Abrir ${groupLabel} ${group.name}`}
                      >
                        <span className="flex min-w-0 flex-1 items-center gap-1.5 text-xs font-bold text-slate-600">
                          <Users size={14} className="shrink-0 text-slate-400" />
                          <span className="font-black" style={{ color: brandPrimary }}>{personCount}</span>
                          <span className="truncate">{personLabelPlural}</span>
                        </span>
                        <span className="h-4 w-px shrink-0 bg-slate-200" />
                        <span className="flex min-w-0 flex-1 items-center justify-end gap-1.5 text-xs font-bold text-slate-600">
                          <User size={14} className="shrink-0" style={{ color: brandSecondary }} />
                          <span className="font-black" style={{ color: brandSecondary }}>{teamCount}</span>
                          <span>equipo</span>
                        </span>
                      </button>

                      <div className="mt-2 flex min-w-0 items-center justify-between gap-2">
                        <p className="min-w-0 truncate text-[10px] text-slate-400" title={teamSummary || 'Sin personal asignado'}>
                          {teamSummary || 'Sin personal asignado'}
                        </p>
                        <div className="flex shrink-0 items-center gap-2">
                          {group.institucionalDrive && (
                            <button
                              type="button"
                              onClick={() => window.open(group.institucionalDrive, '_blank', 'noopener,noreferrer')}
                              className="rounded-md p-1 transition hover:brightness-95"
                              style={{ color: brandSecondary }}
                              title="Abrir Drive institucional"
                              aria-label={`Abrir Drive de ${group.name}`}
                            >
                              <ExternalLink size={14} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setSelectedGroupDetails(group)}
                            className="whitespace-nowrap text-[10px] font-extrabold transition hover:underline"
                            style={{ color: brandPrimary }}
                          >
                            Ver detalle
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ==========================================
          VISTA RÁPIDA DE PERSONA
      =========================================== */}

      {selectedStudent && (
        <QuickStudentModal
          student={selectedStudent}
          institutionMode={institutionMode}
          personLabel={personLabel}
          groupsForStudent={assignedGroupsForStudent(
            selectedStudent
          )}
          onClose={() =>
            setSelectedStudent(null)
          }
          onOpenFullLegajo={() =>
            openFullLegajo(
              selectedStudent
            )
          }
          onOpenBitacora={() => {
            setShowBitacoraModal(
              selectedStudent
            );
            setSelectedStudent(null);
          }}
        />
      )}

      {/* ==========================================
          BITÁCORA EXPRESS
      =========================================== */}

      {showBitacoraModal &&
        currentBitacoraStudent && (
          <BitacoraExpressModal
            student={
              currentBitacoraStudent
            }
            entries={
              currentBitacoraEntries
            }
            personLabel={personLabel}
            isWriting={isWriting}
            newNote={newNote}
            setNewNote={setNewNote}
            setIsWriting={setIsWriting}
            saving={savingIncident}
            onClose={() => {
              setShowBitacoraModal(
                null
              );
              setIsWriting(false);
              setNewNote('');
              setEditingBitacoraEntry(
                null
              );
              setEditingBitacoraText(
                ''
              );
            }}
            onQuickIncident={
              handleQuickIncident
            }
            onSaveNote={
              handleSaveWrittenNote
            }
            editingEntry={
              editingBitacoraEntry
            }
            editingText={
              editingBitacoraText
            }
            setEditingText={
              setEditingBitacoraText
            }
            onStartEdit={
              handleStartEditBitacora
            }
            onSaveEdit={
              handleSaveEditBitacora
            }
            onCancelEdit={() => {
              setEditingBitacoraEntry(
                null
              );
              setEditingBitacoraText(
                ''
              );
            }}
            onDelete={
              handleDeleteBitacora
            }
            onPrint={() =>
              printBitacora(
                currentBitacoraStudent,
                currentBitacoraEntries
              )
            }
          />
        )}

      {/* ==========================================
          VISTA DEL GRUPO
      =========================================== */}

     {/* ==========================================
          VISTA DEL GRUPO
      =========================================== */}

      {selectedGroupDetails && (
        <GroupDetailModal
          group={
            gruposFinales.find(g => g.id === selectedGroupDetails.id) ||
            selectedGroupDetails
          }
          institutionMode={institutionMode}
          groupLabel={groupLabel}
          personLabelPlural={personLabelPlural}
          messages={sortedGroupMessages}
          onClose={() => setSelectedGroupDetails(null)}
          onOpenStudent={student => setSelectedStudent(student)}
          onOpenBitacora={student => {
            setShowBitacoraModal(student);
            setSelectedGroupDetails(null);
          }}
          onAddComment={event =>
            handleAddGroupComment(event, selectedGroupDetails)
          }
          onOpenDrive={() => {
            if (selectedGroupDetails.institucionalDrive) {
              window.open(
                selectedGroupDetails.institucionalDrive,
                '_blank',
                'noopener,noreferrer'
              );
            }
          }}
          onManageMembers={
            isManagement
              ? () => setManagingMembersGroup(selectedGroupDetails)
              : null
          }
          onEdit={
            isManagement
              ? () => openEditGroup(selectedGroupDetails)
              : null
          }
        />
      )}

      {/* ==========================================
          GESTIONAR INTEGRANTES DEL GRUPO / TALLER
      =========================================== */}

      {managingMembersGroup && (
        <ManageGroupMembersModal
          group={
            gruposFinales.find(g => g.id === managingMembersGroup.id) ||
            managingMembersGroup
          }
          allStudents={students}
          turnOptions={turnOptions}
          groupLabel={groupLabel}
          personLabel={personLabel}
          personLabelPlural={personLabelPlural}
          savingMemberId={savingMemberId}
          onToggleMember={handleToggleStudentInGroup}
          onClose={() => setManagingMembersGroup(null)}
        />
      )}

      {/* ==========================================
          CREAR / EDITAR GRUPO
      =========================================== */}

      {editingGroup && (
        <GroupFormModal
          editingGroup={
            editingGroup
          }
          institutionMode={
            institutionMode
          }
          groupLabel={groupLabel}
          groupLabelPlural={
            groupLabelPlural
          }
          turnOptions={turnOptions}
          scheduleTypeOptions={
            scheduleTypeOptions
          }
          roleOptions={roleOptions}
          defaultGroupRole={defaultGroupRole}
          normalizeRoles={
            normalizeRoles
          }
          staffList={staffList}
          staffSelections={
            staffSelections
          }
          setStaffSelections={
            setStaffSelections
          }
          onClose={() => {
            setEditingGroup(null);
            setStaffSelections({});
          }}
          onSubmit={
            handleUpdateGroup
          }
          saving={updatingGroup}
        />
      )}

      {/* ==========================================
          IMPRESIÓN
      =========================================== */}

      {showPrintOptions && (
        <PrintOptionsModal
          printMode={printMode}
          setPrintMode={
            setPrintMode
          }
          onClose={() =>
            setShowPrintOptions(
              false
            )
          }
          onConfirm={() => {
            printGroups(
              groupsToPrint
            );
            setShowPrintOptions(
              false
            );
          }}
          groupLabelPlural={
            groupLabelPlural
          }
          personLabelPlural={
            personLabelPlural
          }
          printFields={printFields}
          setPrintFields={setPrintFields}
          brandPrimary={brandPrimary}
          brandPrimarySoft={brandPrimarySoft}
        />
      )}
    </div>
  );
}

function QuickStudentModal({
  student,
  institutionMode,
  personLabel,
  groupsForStudent,
  onClose,
  onOpenFullLegajo,
  onOpenBitacora
}) {
  const age = calculateAge(
    student.birthDate
  );
  const driveFolderUrl = String(student?.driveFolderUrl || '').trim();
  const safeDriveFolderUrl = /^https?:\/\//i.test(driveFolderUrl)
    ? driveFolderUrl
    : '';

  return (
    <div className="fixed inset-0 z-[700] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white rounded-t-3xl sm:rounded-[32px] w-full max-w-2xl max-h-[96dvh] sm:max-h-[92vh] overflow-hidden shadow-2xl flex flex-col">

        <div className="p-3 sm:p-5 md:p-6 border-b border-slate-100 flex items-center justify-between gap-2 sm:gap-4 shrink-0">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-16 h-16 rounded-2xl bg-violet-100 overflow-hidden flex items-center justify-center text-violet-600 shrink-0">
              {student.photoUrl ? (
                <img
                  src={student.photoUrl}
                  alt=""
                  className="w-full h-full object-cover"
                />
              ) : (
                <User size={25} />
              )}
            </div>

            <div className="min-w-0">
              <h3 className="text-xl font-black text-slate-900 truncate">
                {student.lastName || ''}, {student.firstName || ''}
              </h3>

              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mt-1">
                Legajo rápido · {personLabel}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-10 min-w-10 p-2.5 rounded-xl bg-slate-100 text-slate-500 hover:text-red-500 transition"
          >
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 md:p-6 space-y-5">

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <MiniInfo
              icon={<FileText size={15} />}
              label="DNI"
              value={
                student.dni ||
                'Sin datos'
              }
            />

            <MiniInfo
              icon={<CalendarDays size={15} />}
              label="Nacimiento"
              value={
                formatDate(
                  student.birthDate
                ) || 'Sin datos'
              }
            />

            <MiniInfo
              icon={<User size={15} />}
              label="Edad"
              value={
                age === null
                  ? 'Sin datos'
                  : `${age} años`
              }
            />

            <MiniInfo
              icon={<Phone size={15} />}
              label="Teléfono"
              value={
                student.phone ||
                'Sin datos'
              }
            />
          </div>

          <section className="bg-slate-50 rounded-2xl border border-slate-200 p-4">
            <p className="text-[9px] font-black uppercase tracking-widest text-slate-400 mb-3">
              Contactos
            </p>

            <div className="grid md:grid-cols-2 gap-4">
              <ContactQuick
                icon={<User size={15} />}
                label="Responsable 1"
                value={student.motherName || 'Sin cargar'}
                detail={student.motherContact || ''}
              />

              <ContactQuick
                icon={<User size={15} />}
                label="Responsable 2"
                value={student.fatherName || 'Sin cargar'}
                detail={student.fatherContact || ''}
              />

              <ContactQuick
                icon={<Phone size={15} />}
                label="Emergencia"
                value={student.emergencyContact || 'Sin cargar'}
                detail=""
              />

              <ContactQuick
                icon={<Mail size={15} />}
                label="Email"
                value={student.email || 'Sin cargar'}
                detail=""
              />
            </div>
          </section>

          <section className="bg-white rounded-2xl border border-slate-200 p-4">
            <p className="text-[9px] font-black uppercase tracking-widest text-slate-400 mb-3">
              Ubicación
            </p>

            <div className="flex items-start gap-3">
              <div className="p-2 rounded-xl bg-violet-50 text-violet-600">
                <MapPin size={17} />
              </div>

              <div>
                <p className="text-xs font-black text-slate-700">
                  {student.address || 'Sin dirección registrada'}
                </p>
                <p className="text-[10px] font-bold text-slate-400 mt-1">
                  {student.city || 'Sin localidad registrada'}
                </p>
              </div>
            </div>
          </section>

          {safeDriveFolderUrl && (
            <section className="rounded-2xl border border-blue-200 bg-blue-50/60 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <p className="text-[9px] font-black uppercase tracking-widest text-blue-700">
                  Carpeta digital
                </p>
                <p className="mt-1 text-xs text-slate-600">
                  Documentación y archivos del {personLabel}
                </p>
              </div>
              <a
                href={safeDriveFolderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-black text-white hover:bg-blue-700 transition"
              >
                <ExternalLink size={15} />
                Abrir carpeta de Drive
              </a>
            </section>
          )}

          {groupsForStudent.length > 0 && (
            <section className="bg-violet-50/60 border border-violet-100 rounded-2xl p-4">
              <p className="text-[9px] font-black uppercase tracking-widest text-violet-600 mb-3">
                {institutionMode === 'day_center'
                  ? 'Participación actual'
                  : institutionMode === 'clinic'
                  ? 'Espacios actuales'
                  : 'Asignación actual'}
              </p>

              <div className="flex flex-wrap gap-2">
                {groupsForStudent.map(item => (
                  <span
                    key={`${item.group.id}-${item.turn?.id || 'sin-turno'}`}
                    className="px-3 py-2 rounded-xl bg-white border border-violet-100 text-xs font-black text-slate-700"
                  >
                    {item.group.name}
                    {item.turn?.name
                      ? ` · ${item.turn.name}`
                      : ''}
                  </span>
                ))}
              </div>
            </section>
          )}
        </div>

        <div className="p-4 border-t border-slate-100 flex flex-col sm:flex-row gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenBitacora}
            className="flex-1 px-4 py-3 rounded-xl bg-emerald-50 text-emerald-700 font-black text-xs flex items-center justify-center gap-2 hover:bg-emerald-100 transition"
          >
            <Zap size={16} />
            Bitácora Express
          </button>

          <button
            type="button"
            onClick={onOpenFullLegajo}
            className="flex-1 px-4 py-3 rounded-xl bg-violet-600 text-white font-black text-xs flex items-center justify-center gap-2 hover:bg-violet-700 transition"
          >
            <ChevronRight size={16} />
            Ver legajo completo
          </button>
        </div>
      </div>
    </div>
  );
}

function MiniInfo({
  icon,
  label,
  value
}) {
  return (
    <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3">
      <div className="flex items-center gap-2 text-violet-500">
        {icon}
        <span className="text-[8px] font-black uppercase tracking-widest text-slate-400">
          {label}
        </span>
      </div>
      <p className="text-xs font-black text-slate-700 mt-2 break-words">
        {value}
      </p>
    </div>
  );
}

function ContactQuick({
  icon,
  label,
  value,
  detail
}) {
  return (
    <div className="flex items-start gap-2">
      <div className="text-violet-500 mt-0.5">
        {icon}
      </div>

      <div className="min-w-0">
        <p className="text-[8px] font-black uppercase tracking-widest text-slate-400">
          {label}
        </p>
        <p className="text-xs font-black text-slate-700 mt-1 break-words">
          {value}
        </p>
        {detail && (
          <p className="text-[10px] font-bold text-blue-600 mt-0.5 break-words">
            {detail}
          </p>
        )}
      </div>
    </div>
  );
}

function BitacoraExpressModal({
  student,
  entries,
  personLabel,
  isWriting,
  newNote,
  setNewNote,
  setIsWriting,
  saving,
  onClose,
  onQuickIncident,
  onSaveNote,
  editingEntry,
  editingText,
  setEditingText,
  onStartEdit,
  onSaveEdit,
  onCancelEdit,
  onDelete,
  onPrint
}) {
  const sortedEntries = [...entries].sort(
    (a, b) =>
      new Date(b.date || 0) -
      new Date(a.date || 0)
  );

  return (
    <div className="fixed inset-0 z-[800] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white rounded-t-3xl sm:rounded-[32px] w-full max-w-2xl max-h-[96dvh] sm:max-h-[92vh] overflow-hidden shadow-2xl flex flex-col">

        <div className="p-5 md:p-6 border-b border-slate-100 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h3 className="text-xl font-black text-slate-900 uppercase italic">
              Bitácora Express
            </h3>
            <p className="text-xs font-bold text-slate-500 mt-1">
              {student.firstName} {student.lastName}
              {' · '}
              {personLabel}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onPrint}
              className="min-h-10 min-w-10 p-2.5 rounded-xl bg-violet-50 text-violet-700 hover:bg-violet-100 transition"
              title="Imprimir bitácora"
            >
              <Printer size={19} />
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2.5 rounded-xl bg-slate-100 text-slate-500 hover:text-red-500 transition"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="p-5 border-b border-slate-100 bg-slate-50 shrink-0">
          {!isWriting ? (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {INCIDENT_TYPES.map(incident => (
                <button
                  type="button"
                  key={incident.label}
                  disabled={saving}
                  onClick={() =>
                    onQuickIncident(
                      incident
                    )
                  }
                  className={`min-h-[78px] rounded-2xl border-2 flex flex-col items-center justify-center gap-1 px-2 py-3 transition active:scale-95 disabled:opacity-50 ${incident.className}`}
                >
                  <span className="text-xl leading-none">
                    {incident.emoji}
                  </span>
                  <span className="text-[8px] font-black uppercase tracking-tight text-center leading-tight">
                    {incident.label}
                  </span>
                </button>
              ))}

              <button
                type="button"
                onClick={() =>
                  setIsWriting(true)
                }
                className="col-span-2 md:col-span-4 py-3 rounded-2xl bg-slate-900 text-white text-[10px] font-black uppercase tracking-wider hover:bg-slate-800 transition flex items-center justify-center gap-2"
              >
                <Edit3 size={14} />
                Redactar nota escrita
              </button>
            </div>
          ) : (
            <div>
              <textarea
                autoFocus
                value={newNote}
                onChange={event =>
                  setNewNote(
                    event.target.value
                  )
                }
                placeholder="¿Qué pasó? Escribí un registro breve..."
                className="w-full h-28 p-3 rounded-2xl bg-white border border-slate-200 outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100 text-sm font-medium resize-none"
              />

              <div className="flex gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsWriting(false);
                    setNewNote('');
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-500 text-xs font-black"
                >
                  Cancelar
                </button>

                <button
                  type="button"
                  onClick={onSaveNote}
                  disabled={
                    saving ||
                    !newNote.trim()
                  }
                  className="flex-[2] py-2.5 rounded-xl bg-violet-600 text-white text-xs font-black disabled:opacity-50"
                >
                  {saving
                    ? 'Guardando...'
                    : 'Guardar nota'}
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          <div className="flex items-center justify-between gap-3 mb-1">
            <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">
              Registros
            </p>

            <span className="text-[9px] font-black uppercase tracking-widest bg-slate-100 text-slate-500 px-2.5 py-1 rounded-full">
              {sortedEntries.length}
            </span>
          </div>

          {sortedEntries.length === 0 ? (
            <div className="py-10 text-center border border-dashed border-slate-200 rounded-2xl">
              <Zap size={26} className="mx-auto text-slate-300" />
              <p className="text-xs font-bold text-slate-400 mt-2">
                Todavía no hay registros.
              </p>
            </div>
          ) : (
            sortedEntries.map(entry => {
              const tone =
                entry.severity ===
                'positive'
                  ? 'border-emerald-200 bg-emerald-50/70'
                  : entry.severity ===
                    'high'
                  ? 'border-red-200 bg-red-50/70'
                  : 'border-orange-200 bg-orange-50/70';

              const editing =
                editingEntry?.id ===
                entry.id;

              return (
                <div
                  key={entry.id}
                  className={`rounded-2xl border p-3.5 ${tone}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[8px] font-black uppercase tracking-widest text-slate-500">
                          {entry.type ||
                            'Registro'}
                        </span>
                        <span className="text-[8px] font-bold text-slate-400">
                          {formatDateTime(
                            entry.date
                          )}
                        </span>
                      </div>

                      {editing ? (
                        <div className="mt-2">
                          <textarea
                            value={
                              editingText
                            }
                            onChange={event =>
                              setEditingText(
                                event.target
                                  .value
                              )
                            }
                            className="w-full p-3 rounded-xl bg-white border border-slate-200 text-sm font-medium outline-none focus:border-violet-400 resize-none"
                            rows={3}
                          />

                          <div className="flex gap-2 mt-2">
                            <button
                              type="button"
                              onClick={
                                onCancelEdit
                              }
                              className="px-3 py-2 rounded-lg bg-slate-100 text-slate-500 text-[10px] font-black"
                            >
                              Cancelar
                            </button>

                            <button
                              type="button"
                              onClick={
                                onSaveEdit
                              }
                              disabled={
                                !editingText.trim()
                              }
                              className="px-3 py-2 rounded-lg bg-violet-600 text-white text-[10px] font-black disabled:opacity-50"
                            >
                              Guardar cambios
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <p className="text-sm font-black text-slate-800 leading-snug mt-2">
                            {entry.text ||
                              entry.type}
                          </p>

                          <p className="text-[9px] font-bold uppercase text-slate-400 mt-2">
                            Registrado por:{' '}
                            {entry.author ||
                              'Usuario'}
                          </p>
                        </>
                      )}
                    </div>

                    {!editing && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            onStartEdit(
                              entry
                            )
                          }
                          className="p-2 rounded-lg bg-white/80 text-slate-500 hover:text-violet-600 transition"
                          title="Editar registro"
                        >
                          <Edit3 size={14} />
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            onDelete(entry)
                          }
                          className="p-2 rounded-lg bg-white/80 text-slate-500 hover:text-red-600 transition"
                          title="Eliminar registro"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

function GroupDetailModal({
  group,
  institutionMode,
  groupLabel = 'grupo',
  personLabelPlural,
  messages,
  onClose,
  onOpenStudent,
  onOpenBitacora,
  onAddComment,
  onOpenDrive,
  onManageMembers,
  onEdit
}) {
  const members = [...(group.students || [])].sort(
    (a, b) =>
      (a.lastName || '').localeCompare(
        b.lastName || ''
      )
  );

  const groupSubtitle = [
    group.turnLabels?.join(' · '),
    institutionMode === 'school'
      ? group.levelId
      : '',
    institutionMode === 'school'
      ? group.sectionId
      : '',
    group.classroom
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="fixed inset-0 z-[600] bg-slate-900/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-3 md:p-5">
      <div className="bg-white rounded-t-3xl sm:rounded-[28px] md:rounded-[34px] w-full max-w-7xl h-[96dvh] sm:h-[92vh] max-h-[96dvh] sm:max-h-[92vh] overflow-hidden shadow-2xl flex flex-col">

        <div className="p-5 md:p-6 border-b border-slate-100 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0 flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-violet-100 text-violet-700 flex items-center justify-center shrink-0">
              <Users size={23} />
            </div>

            <div className="min-w-0">
              <h2 className="text-lg sm:text-2xl font-black text-slate-900 uppercase italic truncate">
                {group.name}
              </h2>

              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mt-1 truncate">
                {groupSubtitle || 'Organización institucional'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {group.institucionalDrive && (
              <button
                type="button"
                onClick={onOpenDrive}
                className="min-h-10 px-2.5 sm:px-3.5 py-2.5 rounded-xl bg-blue-50 text-blue-700 text-xs font-black flex items-center gap-1.5 hover:bg-blue-100 transition"
              >
                <ExternalLink size={15} />
                <span className="hidden sm:inline">Drive</span>
              </button>
            )}

            {onEdit && (
              <button
                type="button"
                onClick={onEdit}
                className="p-2.5 rounded-xl bg-violet-50 text-violet-700 hover:bg-violet-100 transition"
                title="Editar"
              >
                <Edit3 size={18} />
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-2.5 rounded-xl bg-slate-100 text-slate-500 hover:text-red-500 transition"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">

          {/* INTEGRANTES */}
          <div className="w-full lg:w-[48%] lg:min-h-0 border-r-0 lg:border-r border-b lg:border-b-0 border-slate-100 lg:overflow-y-auto bg-slate-50/70 p-3 sm:p-5 md:p-6">

           <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <p className="text-[9px] font-black uppercase tracking-widest text-violet-500">
                  Integrantes
                </p>
                <h3 className="text-lg font-black text-slate-900 mt-1">
                  {group.students.length} {personLabelPlural}
                </h3>
              </div>

              {onManageMembers ? (
                <button
                  type="button"
                  onClick={onManageMembers}
                  className="min-h-11 w-full sm:w-auto justify-center px-3.5 py-2 rounded-xl bg-violet-600 text-white text-xs font-black flex items-center gap-1.5 hover:bg-violet-700 transition shadow-sm"
                >
                  <UserPlus size={15} />
                  Sumar / quitar {personLabelPlural}
                </button>
              ) : (
                <span className="text-[9px] font-black uppercase tracking-widest text-slate-400 bg-white border border-slate-200 px-2.5 py-1.5 rounded-full">
                  Click para ver datos
                </span>
              )}
            </div>

            <div className="space-y-2">
              {members.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
                  <UsersRound size={28} className="mx-auto text-slate-300" />
                  <p className="text-xs font-bold text-slate-400 mt-2">
                    Todavía no hay personas asignadas a este {institutionMode === 'day_center' ? 'taller' : 'grupo'}.
                  </p>
                </div>
              ) : (
                members.map(person => (
                  <div
                    key={person.id}
                    className="bg-white rounded-2xl border border-slate-200 p-3 flex items-center gap-2.5 sm:gap-3 shadow-sm"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onOpenStudent(person)
                      }
                      className="w-12 h-12 rounded-xl bg-violet-100 overflow-hidden shrink-0 flex items-center justify-center text-violet-600 font-black"
                    >
                      {person.photoUrl ? (
                        <img
                          src={person.photoUrl}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        (person.firstName?.[0] || '?').toUpperCase()
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onOpenStudent(person)
                      }
                      className="min-w-0 flex-1 text-left"
                    >
                      <p className="text-xs font-black uppercase text-slate-800 truncate">
                        {person.lastName || ''}, {person.firstName || ''}
                      </p>
                      <div className="flex flex-wrap gap-x-2 gap-y-1 mt-1">
                        <span className="text-[9px] font-black uppercase text-violet-500">
                          {calculateAge(person.birthDate) ?? '-'} años
                        </span>
                        {person.dni && (
                          <span className="text-[9px] font-bold text-slate-400">
                            DNI {person.dni}
                          </span>
                        )}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onOpenBitacora(person)
                      }
                      className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 border border-amber-100 hover:bg-amber-100 transition flex items-center justify-center shrink-0"
                      title="Abrir Bitácora Express"
                    >
                      <Zap size={19} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* MURO */}
          <div className="w-full lg:flex-1 lg:min-h-0 flex flex-col bg-slate-50 min-h-[420px]">
            <div className="p-3 sm:p-5 md:p-6 bg-white border-b border-slate-100 shrink-0 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-orange-500 text-white">
                  <MessageSquare size={17} />
                </div>
                <div>
                  <p className="text-[9px] font-black uppercase tracking-widest text-orange-500">
                    Comunicación interna
                  </p>
                  <h3 className="text-lg font-black text-slate-900 mt-0.5">
                    Muro del {institutionMode === 'day_center' ? 'taller' : 'grupo'}
                  </h3>
                </div>
              </div>

              <span className="text-[8px] font-black uppercase tracking-widest bg-slate-100 text-slate-400 px-2.5 py-1.5 rounded-full">
                Novedades del equipo
              </span>
            </div>

            <div className="flex-1 min-h-[180px] overflow-y-auto p-3 sm:p-5 md:p-8 space-y-3">
              {messages.length === 0 ? (
                <div className="h-full min-h-[300px] flex flex-col items-center justify-center text-center">
                  <div className="w-20 h-20 rounded-full bg-slate-200 flex items-center justify-center">
                    <MessageSquare size={30} className="text-slate-400" />
                  </div>
                  <p className="text-xs font-black uppercase text-slate-500 mt-4">
                    El muro está vacío
                  </p>
                  <p className="text-[10px] font-bold text-slate-400 mt-1">
                    Dejá la primera novedad del equipo.
                  </p>
                </div>
              ) : (
                messages.map(message => {
                  const mine =
                    message.authorId ===
                    group.currentUserId;

                  return (
                    <div
                      key={message.id}
                      className="flex justify-start"
                    >
                      <div className="max-w-[90%] md:max-w-[78%] bg-white rounded-2xl border border-slate-200 shadow-sm p-4">
                        <p className="text-[8px] font-black uppercase tracking-widest text-violet-500">
                          {message.author || 'Usuario'}
                          {' · '}
                          {message.createdAt?.seconds
                            ? new Date(
                                message.createdAt.seconds * 1000
                              ).toLocaleTimeString('es-AR', {
                                hour: '2-digit',
                                minute: '2-digit'
                              })
                            : 'Ahora'}
                        </p>
                        <p className="text-sm font-bold text-slate-700 leading-relaxed mt-1">
                          {message.text}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="p-3 sm:p-4 md:p-5 bg-white border-t border-slate-100 shrink-0">
              <form
                onSubmit={onAddComment}
                className="flex flex-col sm:flex-row gap-2"
              >
                <input
                  name="comment"
                  autoComplete="off"
                  placeholder="Escribí una novedad importante para el equipo..."
                  className="flex-1 p-3.5 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-semibold text-slate-700 outline-none focus:border-orange-300 focus:bg-white transition"
                />
                <button
                  type="submit"
                  className="min-h-11 sm:min-w-12 bg-orange-500 text-white p-3.5 rounded-2xl shadow-sm hover:bg-orange-600 transition flex items-center justify-center"
                >
                  <Send size={19} />
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
function ManageGroupMembersModal({
  group,
  allStudents,
  turnOptions,
  groupLabel,
  personLabel,
  personLabelPlural,
  savingMemberId,
  onToggleMember,
  onClose
}) {
  const [search, setSearch] = useState('');
  const groupTurnIds = Array.isArray(group.turnIds) && group.turnIds.length > 0
    ? group.turnIds
    : turnOptions[0]?.id
    ? [turnOptions[0].id]
    : [''];

  const [selectedTurnId, setSelectedTurnId] = useState(groupTurnIds[0] || '');

  const filtered = useMemo(() => {
    const q = normalizeText(search);
    return (allStudents || []).filter(student => {
      if (!q) return true;
      return normalizeText(
        `${student.lastName || ''} ${student.firstName || ''} ${student.dni || ''}`
      ).includes(q);
    });
  }, [allStudents, search]);

  const isStudentInGroup = student => {
    const assignments = student.groupAssignments || [];
    return assignments.some(assignment =>
      getAssignmentPlacements(assignment).some(
        p =>
          p.groupId === group.id &&
          (!selectedTurnId || !p.turnId || p.turnId === selectedTurnId)
      )
    );
  };

  return (
    <div className="fixed inset-0 z-[950] bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white rounded-t-3xl sm:rounded-[30px] w-full max-w-2xl max-h-[96dvh] sm:max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest text-violet-600">
              Asignación directa · {group.name}
            </p>
            <h3 className="text-lg font-black text-slate-900 mt-0.5">
              Sumar o quitar {personLabelPlural}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-100 text-slate-500 hover:text-red-500"
          >
            <X size={19} />
          </button>
        </div>

        <div className="p-4 border-b border-slate-100 bg-slate-50 space-y-3">
          {groupTurnIds.length > 1 && (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-black uppercase text-slate-400">
                Turno / franja:
              </span>
              {groupTurnIds.map(tid => {
                const tName =
                  turnOptions.find(t => t.id === tid)?.name || tid;
                return (
                  <button
                    key={tid}
                    type="button"
                    onClick={() => setSelectedTurnId(tid)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition ${
                      selectedTurnId === tid
                        ? 'bg-violet-600 text-white'
                        : 'bg-white border border-slate-200 text-slate-600'
                    }`}
                  >
                    {tName}
                  </button>
                );
              })}
            </div>
          )}

          <div className="relative">
            <Search
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={`Buscar ${personLabel} por apellido, nombre o DNI...`}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-slate-200 text-xs font-bold outline-none focus:border-violet-400"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {filtered.length === 0 ? (
            <p className="text-center text-xs font-bold text-slate-400 py-8">
              No se encontraron {personLabelPlural}.
            </p>
          ) : (
            filtered.map(student => {
              const assigned = isStudentInGroup(student);
              const busy = savingMemberId === student.personId;

              return (
                <div
                  key={student.personId}
                  className={`flex items-center justify-between gap-3 p-3 rounded-2xl border transition ${
                    assigned
                      ? 'border-emerald-200 bg-emerald-50/60'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-black text-slate-800 truncate">
                      {student.lastName}, {student.firstName}
                    </p>
                    <p className="text-[10px] font-semibold text-slate-400">
                      DNI: {student.dni || 'Sin dato'}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      onToggleMember(student, group, selectedTurnId)
                    }
                    className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition shrink-0 ${
                      assigned
                        ? 'bg-white border border-red-200 text-red-600 hover:bg-red-50'
                        : 'bg-violet-600 text-white hover:bg-violet-700'
                    } disabled:opacity-50`}
                  >
                    {busy ? (
                      'Guardando…'
                    ) : assigned ? (
                      <>
                        <X size={14} /> Quitar
                      </>
                    ) : (
                      <>
                        <Check size={14} /> Sumar al {groupLabel}
                      </>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="p-4 border-t border-slate-100 bg-white flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-black"
          >
            Listo
          </button>
        </div>
      </div>
    </div>
  );
}
function GroupFormModal({
  editingGroup,
  institutionMode,
  groupLabel,
  groupLabelPlural,
  turnOptions,
  scheduleTypeOptions,
  roleOptions,
  normalizeRoles,
  staffList,
  staffSelections,
  setStaffSelections,
  onClose,
  onSubmit,
  saving
}) {
  const isSchool =
    institutionMode === 'school';

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[900] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <form
        onSubmit={onSubmit}
        className="bg-white rounded-t-3xl sm:rounded-[32px] w-full max-w-3xl max-h-[96dvh] sm:max-h-[92vh] overflow-hidden shadow-2xl flex flex-col"
      >
        <div className="px-4 py-4 sm:px-6 sm:py-5 border-b border-slate-100 flex items-start justify-between gap-3 shrink-0">
          <div>
            <p className="text-[10px] font-black text-violet-500 uppercase tracking-[0.2em]">
              Organización institucional
            </p>

            <h3 className="text-xl sm:text-2xl font-black text-slate-900 mt-1">
              {editingGroup.isNew
                ? `Crear ${groupLabel}`
                : `Editar ${groupLabel}`}
            </h3>

            <p className="text-xs text-slate-400 mt-1">
              {institutionMode === 'day_center'
                ? 'El taller existe independientemente de las personas. La participación se refleja desde los legajos.'
                : institutionMode === 'clinic'
                ? 'El espacio existe independientemente de las personas atendidas.'
                : 'El grupo existe independientemente de los estudiantes. Las personas se asignan por rol.'}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2.5 rounded-xl bg-slate-100 text-slate-500 hover:text-red-500 transition"
          >
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">

          <section>
            <SectionHeading
              icon={<Grid size={16} />}
              title="Identificación"
            />

            <div className="grid md:grid-cols-2 gap-4">
              <label className="block md:col-span-2">
                <span className={fieldLabelClass}>
                  {institutionMode === 'day_center'
                    ? 'Nombre del taller / grupo'
                    : institutionMode === 'clinic'
                    ? 'Nombre del espacio / equipo'
                    : 'Nombre del grupo'}
                </span>
                <input
                  name="groupName"
                  defaultValue={
                    editingGroup.name || ''
                  }
                  required
                  className={fieldInputClass}
                  placeholder={
                    institutionMode === 'day_center'
                      ? 'Ej.: Taller de Cocina'
                      : institutionMode === 'clinic'
                      ? 'Ej.: Consultorio 2'
                      : 'Ej.: 3° A'
                  }
                />
              </label>

              <label className="block md:col-span-2">
                <span className={fieldLabelClass}>
                  Sede / establecimiento
                </span>
                <input
                  name="siteId"
                  defaultValue={
                    editingGroup.siteId || ''
                  }
                  className={fieldInputClass}
                  placeholder="Sede"
                />
              </label>

              {isSchool && (
                <>
                  <label className="block">
                    <span className={fieldLabelClass}>
                      Nivel
                    </span>
                    <input
                      name="levelId"
                      defaultValue={
                        editingGroup.levelId || ''
                      }
                      className={fieldInputClass}
                      placeholder="Nivel"
                    />
                  </label>

                  <label className="block">
                    <span className={fieldLabelClass}>
                      Sección
                    </span>
                    <input
                      name="sectionId"
                      defaultValue={
                        editingGroup.sectionId || ''
                      }
                      className={fieldInputClass}
                      placeholder="Sección"
                    />
                  </label>
                </>
              )}

              <label className="block">
                <span className={fieldLabelClass}>
                  Aula / espacio
                </span>
                <input
                  name="classroom"
                  defaultValue={
                    editingGroup.classroom || ''
                  }
                  className={fieldInputClass}
                  placeholder="Ej.: SUM"
                />
              </label>

              {isSchool && (
                <label className="block">
                  <span className={fieldLabelClass}>
                    Jornada del grupo
                  </span>
                  <select
                    name="scheduleType"
                    defaultValue={
                      editingGroup.scheduleType ||
                      scheduleTypeOptions[0]?.id ||
                      ''
                    }
                    className={fieldInputClass}
                  >
                    <option value="">
                      Seleccionar
                    </option>
                    {scheduleTypeOptions.map(
                      option => (
                        <option
                          key={option.id}
                          value={option.id}
                        >
                          {option.name}
                        </option>
                      )
                    )}
                  </select>
                </label>
              )}
            </div>
          </section>

          <section>
            <SectionHeading
              icon={<Clock3 size={16} />}
              title={
                institutionMode === 'school'
                  ? 'Turnos'
                  : 'Franjas / turnos'
              }
            />

            {turnOptions.length === 0 ? (
              <div className="p-4 rounded-2xl bg-amber-50 border border-amber-100 text-xs font-bold text-amber-700">
                No hay turnos configurados en la institución.
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {turnOptions.map(
                  turnOption => (
                    <label
                      key={turnOption.id}
                      className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        name="turnId"
                        value={turnOption.id}
                        defaultChecked={(
                          editingGroup.turnIds || []
                        ).includes(
                          turnOption.id
                        )}
                        className="accent-violet-600"
                      />
                      <span className="text-xs font-bold text-slate-600">
                        {turnOption.name}
                      </span>
                    </label>
                  )
                )}
              </div>
            )}
          </section>

          <section>
            <SectionHeading
              icon={<Settings2 size={16} />}
              title="Roles habilitados"
            />

            <p className="text-xs text-slate-400 mb-4">
              Los roles salen de Configuración. Los roles marcados como obligatorios se mantienen habilitados.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {roleOptions.map(role => {
                const checked =
                  normalizeRoles(
                    editingGroup.enabledRoles ||
                      []
                  ).includes(
                    role.id
                  );

                const required =
                  Boolean(
                    role.requiredForGroup
                  );

                return (
                  <label
                    key={role.id}
                    className={`flex items-center justify-between p-3 rounded-xl border ${
                      checked
                        ? 'border-violet-200 bg-violet-50'
                        : 'border-slate-200 bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        name="roleId"
                        value={role.id}
                        defaultChecked={
                          checked
                        }
                        disabled={
                          required
                        }
                        className="accent-violet-600"
                      />
                      <span className="text-xs font-black text-slate-700">
                        {role.name}
                      </span>
                    </span>

                    {required && (
                      <span className="text-[8px] font-black uppercase text-violet-500">
                        Obligatorio
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
          </section>

          <section>
            <SectionHeading
              icon={<UserPlus size={16} />}
              title="Personal asignado"
            />

            <div className="space-y-2">
              {normalizeRoles(
                editingGroup.enabledRoles || []
              ).map(roleId => (
                <div
                  key={roleId}
                  className="grid md:grid-cols-[1fr_1.5fr] items-center gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200"
                >
                  <span className="text-[10px] font-black uppercase text-slate-500">
                    {roleOptions.find(
                      role =>
                        role.id ===
                        roleId
                    )?.name ||
                      roleId}
                  </span>

                  <select
                    value={
                      staffSelections[
                        roleId
                      ] || ''
                    }
                    onChange={event =>
                      setStaffSelections(
                        previous => ({
                          ...previous,
                          [roleId]:
                            event.target
                              .value
                        })
                      )
                    }
                    className="p-2.5 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-700 outline-none"
                  >
                    <option value="">
                      Sin asignar
                    </option>

                    {staffList
                      .slice()
                      .sort((a, b) =>
                        (
                          a.fullName ||
                          `${a.lastName || ''}, ${a.firstName || ''}`
                        ).localeCompare(
                          b.fullName ||
                            `${b.lastName || ''}, ${b.firstName || ''}`
                        )
                      )
                      .map(person => (
                        <option
                          key={person.id}
                          value={person.id}
                        >
                          {person.fullName ||
                            `${person.lastName || ''}, ${person.firstName || ''}`}
                        </option>
                      ))}
                  </select>
                </div>
              ))}
            </div>

            {staffList.length === 0 && (
              <div className="mt-3 p-3 rounded-xl bg-amber-50 border border-amber-100 text-xs text-amber-700">
                Todavía no hay personal cargado. {groupLabel.charAt(0).toUpperCase() + groupLabel.slice(1)} puede crearse igual.
              </div>
            )}
          </section>

          <section>
            <SectionHeading
              icon={<ExternalLink size={16} />}
              title="Documentación"
            />

            <label className="block">
              <span className={fieldLabelClass}>
                Drive institucional
              </span>
              <input
                name="institucionalDrive"
                defaultValue={
                  editingGroup.institucionalDrive || ''
                }
                className={`${fieldInputClass} bg-blue-50 border-blue-100`}
                placeholder="Pegá aquí el enlace de Drive"
              />
            </label>
          </section>
        </div>

        <div className="p-3 sm:p-4 border-t border-slate-100 flex flex-col-reverse sm:flex-row gap-2 sm:gap-3 shrink-0 bg-white">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-3.5 bg-slate-100 text-slate-500 rounded-xl font-black uppercase text-xs hover:bg-slate-200 transition"
          >
            Cancelar
          </button>

          <button
            type="submit"
            disabled={saving}
            className="flex-[2] py-3.5 bg-violet-600 text-white rounded-xl font-black uppercase text-xs shadow-lg disabled:opacity-60 flex items-center justify-center gap-2"
          >
            <Save size={16} />
            {saving
              ? 'Guardando...'
              : editingGroup.isNew
              ? `Crear ${groupLabel}`
              : 'Guardar cambios'}
          </button>
        </div>
      </form>
    </div>
  );
}

function SectionHeading({
  icon,
  title
}) {
  return (
    <div className="flex items-center gap-2 pb-2 mb-3 border-b border-slate-100">
      <div className="p-2 rounded-lg bg-violet-50 text-violet-600">
        {icon}
      </div>
      <h4 className="text-sm font-black text-slate-800">
        {title}
      </h4>
    </div>
  );
}

const PRINT_FIELD_OPTIONS = [
  { key: 'photo', label: 'Foto' },
  { key: 'fullName', label: 'Nombre y apellido' },
  { key: 'dni', label: 'DNI' },
  { key: 'birthDate', label: 'Fecha de nacimiento' },
  { key: 'age', label: 'Edad' },
  { key: 'level', label: 'Nivel / trayectoria' },
  { key: 'healthInsurance', label: 'Obra social' },
  { key: 'address', label: 'Domicilio y localidad' },
  { key: 'phoneEmail', label: 'Teléfono y correo' },
  { key: 'familyContacts', label: 'Referentes familiares' },
  { key: 'emergencyContact', label: 'Contacto de emergencia' },
  { key: 'cud', label: 'Número y vencimiento del CUD' }
];

function PrintOptionsModal({
  printMode,
  setPrintMode,
  onClose,
  onConfirm,
  groupLabelPlural,
  personLabelPlural,
  printFields,
  setPrintFields,
  brandPrimary = '#6d28d9',
  brandPrimarySoft = 'rgba(109, 40, 217, 0.10)'
}) {
  const hasSelectedField = PRINT_FIELD_OPTIONS.some(option => printFields?.[option.key]);

  return (
    <div className="fixed inset-0 bg-black/60 z-[1000] flex items-center justify-center p-4 backdrop-blur-sm">
      <div className="bg-white rounded-[32px] w-full max-w-xl max-h-[90vh] overflow-y-auto p-6 md:p-7 shadow-2xl border-t-8" style={{ borderTopColor: brandPrimary }}>
        <p className="text-[9px] font-black uppercase tracking-widest" style={{ color: brandPrimary }}>
          Imprimir
        </p>

        <h3 className="text-xl font-black text-slate-900 uppercase italic mt-1">
          Elegí qué querés imprimir
        </h3>

        <div className="flex flex-col gap-3 mt-5">
          <button
            type="button"
            onClick={() => setPrintMode('students')}
            className="p-4 rounded-2xl border-2 text-left transition"
            style={printMode === 'students'
              ? { borderColor: brandPrimary, backgroundColor: brandPrimarySoft }
              : { borderColor: '#f1f5f9' }}
          >
            <p className="font-black text-xs uppercase text-slate-800">
              Listado de {personLabelPlural}
            </p>
            <p className="text-[10px] text-slate-500 mt-1">
              Elegí qué datos personales aparecen en cada {groupLabelPlural}.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setPrintMode('staff')}
            className="p-4 rounded-2xl border-2 text-left transition"
            style={printMode === 'staff'
              ? { borderColor: brandPrimary, backgroundColor: brandPrimarySoft }
              : { borderColor: '#f1f5f9' }}
          >
            <p className="font-black text-xs uppercase text-slate-800">
              Organización de personal
            </p>
            <p className="text-[10px] text-slate-500 mt-1">
              Equipo, turnos y espacios por {groupLabelPlural}.
            </p>
          </button>
        </div>

        {printMode === 'students' && (
          <div className="mt-5 rounded-2xl border p-4" style={{ borderColor: `${brandPrimary}35`, backgroundColor: brandPrimarySoft }}>
            <div className="mb-3">
              <p className="text-xs font-black uppercase" style={{ color: brandPrimary }}>
                Información a incluir
              </p>
              <p className="text-[10px] text-slate-500 mt-1">
                Estas opciones se aplican tanto al imprimir todos los grupos como al imprimir un solo grupo.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
              {PRINT_FIELD_OPTIONS.map(option => (
                <label key={option.key} className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer min-w-0">
                  <input
                    type="checkbox"
                    checked={Boolean(printFields?.[option.key])}
                    onChange={event => setPrintFields(previous => ({
                      ...previous,
                      [option.key]: event.target.checked
                    }))}
                    className="h-4 w-4 shrink-0"
                    style={{ accentColor: brandPrimary }}
                  />
                  <span>{option.label}</span>
                </label>
              ))}
            </div>

            {!hasSelectedField && (
              <p className="text-[10px] font-bold text-red-600 mt-3">
                Seleccioná al menos un dato para generar el listado.
              </p>
            )}
          </div>
        )}

        <div className="flex gap-2 mt-6">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-3 rounded-xl bg-slate-100 text-slate-500 font-black text-xs"
          >
            Cancelar
          </button>

          <button
            type="button"
            onClick={onConfirm}
            disabled={printMode === 'students' && !hasSelectedField}
            className="flex-[2] py-3 rounded-xl text-white font-black text-xs shadow-lg disabled:opacity-40"
            style={{ backgroundColor: brandPrimary }}
          >
            <span className="inline-flex items-center gap-2">
              <Printer size={15} />
              Confirmar e imprimir
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

const fieldLabelClass =
  'text-[10px] font-black text-slate-400 uppercase tracking-widest';
const fieldInputClass =
  'mt-1 w-full p-3.5 bg-slate-50 rounded-xl font-bold text-sm outline-none border border-slate-200 focus:border-violet-400';

if (typeof document !== 'undefined') {
  // Estas clases se inyectan solamente si el proyecto todavía no las tiene.
  // No afectan la lógica de la aplicación.
}
