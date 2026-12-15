import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  query,
  where,
  onSnapshot,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp
} from 'firebase/firestore';
import { isModuleEnabled } from '../config';

import {
  Search,
  Plus,
  User,
  X,
  Edit3,
  Users,
  Filter,
  Trash2,
  BarChart3,
  MapPin,
  Phone,
  Mail,
  CalendarDays,
  Briefcase,
  GraduationCap,
  ChevronRight,
  CheckCircle2,
  AlertCircle,
  Save,
  Printer,
BookOpen,
  Camera,
  UserRound,
  Clock3,
  ExternalLink
} from 'lucide-react';

import { COLLECTIONS } from '../data/collections';

import {
  getActiveStudentGroupAssignment,
  createStudentGroupAssignment,
  closeStudentGroupAssignment
} from '../data/assignments';

const BASE = (db, appId, collectionName) =>
  collection(
    db,
    'artifacts',
    appId,
    'public',
    'data',
    collectionName
  );

const DOC = (db, appId, collectionName, id) =>
  doc(
    db,
    'artifacts',
    appId,
    'public',
    'data',
    collectionName,
    id
  );

const normalizeText = value =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const formatDate = value => {
  if (!value) return '';

  try {
    if (value?.toDate) {
      return value.toDate().toLocaleDateString('es-AR');
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return '';

    return date.toLocaleDateString('es-AR');
  } catch {
    return '';
  }
};

const calculateAge = birthDate => {
  if (!birthDate) return null;

  try {
    const birth = new Date(birthDate);
    const today = new Date();

    let age =
      today.getFullYear() -
      birth.getFullYear();

    const monthDifference =
      today.getMonth() -
      birth.getMonth();

    if (
      monthDifference < 0 ||
      (
        monthDifference === 0 &&
        today.getDate() < birth.getDate()
      )
    ) {
      age--;
    }

    return age;
  } catch {
    return null;
  }
};
export function MatriculaView({
  user,
  db,
  appId,
  initStudentId
}) {
const getCurrentAssignment = student =>
  student?.groupAssignments?.find(
    assignment =>
      assignment.status === 'active' &&
      !assignment.validTo
  ) || null;

const getPlacements = assignment => {
  if (!assignment) {
    return [];
  }

  if (
    Array.isArray(
      assignment.placements
    ) &&
    assignment.placements.length > 0
  ) {
    return assignment.placements;
  }

  // Compatibilidad con asignaciones antiguas
  const groupId =
    assignment.groupId || '';

  const turnIds =
    Array.isArray(
      assignment.turnIds
    )
      ? assignment.turnIds
      : [];

  if (!groupId) {
    return [];
  }

  return turnIds.map(turnId => ({
    groupId,
    turnId
  }));
};

const getPlacementGroupIds =
  assignment =>
    getPlacements(assignment)
      .map(
        placement =>
          placement.groupId
      )
      .filter(Boolean);

const getGroup = groupId =>
  groups.find(
    group =>
      group.id === groupId
  );

// Mira primero el turno actual del grupo/taller para que si cambia en Grupos se refleje acá al instante
const resolveEffectiveTurnId = placement => {
  const grp = getGroup(placement?.groupId);
  const groupTurns =
    Array.isArray(grp?.turnIds) && grp.turnIds.length > 0
      ? grp.turnIds
      : grp?.turnId
      ? [grp.turnId]
      : [];

  if (groupTurns.length === 1) return groupTurns[0];
  if (placement?.turnId && (groupTurns.length === 0 || groupTurns.includes(placement.turnId))) {
    return placement.turnId;
  }
  return groupTurns[0] || placement?.turnId || '';
};

const findTurnObj = turnId => {
  if (!turnId) return null;
  return (
    turns.find(t => t.id === turnId) ||
    turns.find(t => normalizeText(t.name) === normalizeText(turnId)) ||
    turns[Number(String(turnId).replace(/\D/g, '')) - 1] ||
    null
  );
};

const getPlacementTurnIds = assignment => [
  ...new Set(
    getPlacements(assignment)
      .map(resolveEffectiveTurnId)
      .filter(Boolean)
  )
];

const getTurnName = turnId =>
  findTurnObj(turnId)?.name || turnId;

const getTurnLabels = assignment => [
  ...new Set(
    getPlacementTurnIds(assignment)
      .map(turnId => findTurnObj(turnId)?.name)
      .filter(Boolean)
  )
];

const getPlacementsWithNames = assignment =>
  getPlacements(assignment).map(placement => {
    const effectiveTurnId = resolveEffectiveTurnId(placement);
    return {
      ...placement,
      turnId: effectiveTurnId,
      group: getGroup(placement.groupId),
      turn: findTurnObj(effectiveTurnId)
    };
  });

const getScheduleName = assignment => {
  if (!assignment) return '';
  const uniqueTurns = getTurnLabels(assignment);

  if (uniqueTurns.length > 1) {
    const doubleJourneyObj = journeys.find(j => {
      const n = normalizeText(j.name);
      return n.includes('doble') || n.includes('completa');
    });
    return doubleJourneyObj?.name || 'Doble jornada';
  }

  if (uniqueTurns.length === 1) {
    const simpleJourneyObj = journeys.find(j => {
      const n = normalizeText(j.name);
      return !n.includes('doble') && !n.includes('completa');
    });
    return (
      simpleJourneyObj?.name ||
      journeys.find(j => j.id === assignment?.scheduleType)?.name ||
      'Jornada simple'
    );
  }

  return (
    journeys.find(journey => journey.id === assignment?.scheduleType)?.name ||
    assignment?.scheduleType ||
    ''
  );
};

const isDoubleJourney = assignment => {
  if (getTurnLabels(assignment).length > 1) return true;
  const name = normalizeText(getScheduleName(assignment));
  return name.includes('doble') || name.includes('completa');
};
  // ============================================================
  // DATOS
  // ============================================================

  const [students, setStudents] =
    useState([]);

  const [groups, setGroups] =
    useState([]);

  const [
    institutionConfig,
    setInstitutionConfig
  ] = useState({});
const institutionMode =
  institutionConfig?.institutionMode || 'school';

const personLabel =
  institutionMode === 'day_center'
    ? 'concurrente'
    : institutionMode === 'clinic'
    ? 'paciente'
    : 'estudiante';

const personLabelPlural =
  institutionMode === 'day_center'
    ? 'concurrentes'
    : institutionMode === 'clinic'
    ? 'pacientes'
    : 'estudiantes';
  const personLabelCapitalized =
  personLabel.charAt(0).toUpperCase() +
  personLabel.slice(1);

const personLabelPluralCapitalized =
  personLabelPlural.charAt(0).toUpperCase() +
  personLabelPlural.slice(1);
  const [loading, setLoading] =
    useState(true);
  const personSectionSubtitle =
  institutionMode === 'day_center'
    ? 'Legajos y seguimiento'
    : institutionMode === 'clinic'
    ? 'Legajos y atención'
    : 'Legajos y matrícula';

const formSubtitle =
  institutionMode === 'day_center'
    ? 'Datos personales y participación'
    : institutionMode === 'clinic'
    ? 'Datos personales y atención'
    : 'Datos personales y escolaridad';

  // ============================================================
  // INTERFAZ
  // ============================================================

  const [search, setSearch] =
    useState('');

  const [showFilters, setShowFilters] =
    useState(false);

  const [showStats, setShowStats] =
    useState(false);

  const [filters, setFilters] =
    useState({
      status: 'active',
      level: 'all',
      group: 'all',
      turn: 'all',
      journey: 'all',
      gender: 'all'
    });

  const [
    viewingStudent,
    setViewingStudent
  ] = useState(null);

  const [
    showBitacora,
    setShowBitacora
  ] = useState(false);

  const [
    bitacoraEntries,
    setBitacoraEntries
  ] = useState([]);

  const [
    loadingBitacora,
    setLoadingBitacora
  ] = useState(false);

  const [
    editingStudent,
    setEditingStudent
  ] = useState(null);

  const [
    showForm,
    setShowForm
  ] = useState(false);

  const [saving, setSaving] =
    useState(false);

  // ============================================================
  // CARGA DE FIREBASE
  // ============================================================

  useEffect(() => {
    if (!db || !appId) {
      return;
    }

    setLoading(true);

    let people = [];
    let profiles = [];
    let assignments = [];

    const rebuildStudents = () => {
      const peopleById =
        new Map(
          people.map(person => [
            person.id,
            person
          ])
        );

      const result =
        profiles
          .map(profile => {
            const person =
              peopleById.get(
                profile.personId
              ) || {};

            const studentId =
              profile.personId ||
              person.id;

            const currentAssignments =
              assignments.filter(
                item =>
                  item.studentId ===
                    studentId &&
                  item.status ===
                    'active' &&
                  !item.validTo
              );

            return {
              ...person,
              ...profile,

              id: studentId,
              personId: studentId,

              firstName:
                profile.firstName ||
                person.firstName ||
                '',

              lastName:
                profile.lastName ||
                person.lastName ||
                '',

              fullName:
                profile.fullName ||
                person.fullName ||
                `${person.firstName || ''} ${
                  person.lastName || ''
                }`.trim(),

              groupAssignments:
                currentAssignments
            };
          })
          .sort((a, b) =>
            `${a.lastName} ${a.firstName}`
              .localeCompare(
                `${b.lastName} ${b.firstName}`,
                'es'
              )
          );

      setStudents(result);
      setLoading(false);
    };

    const unsubPeople =
      onSnapshot(
        query(
          BASE(
            db,
            appId,
            COLLECTIONS.PEOPLE
          ),
          where(
            'type',
            '==',
            'student'
          )
        ),
        snapshot => {
          people =
            snapshot.docs.map(
              item => ({
                id: item.id,
                ...item.data()
              })
            );

          rebuildStudents();
        }
      );

    const unsubProfiles =
      onSnapshot(
        BASE(
          db,
          appId,
          COLLECTIONS.STUDENT_PROFILES
        ),
        snapshot => {
          profiles =
            snapshot.docs.map(
              item => ({
                id: item.id,
                ...item.data()
              })
            );

          rebuildStudents();
        }
      );

    const unsubAssignments =
      onSnapshot(
        BASE(
          db,
          appId,
          COLLECTIONS.STUDENT_GROUP_ASSIGNMENTS
        ),
        snapshot => {
          assignments =
            snapshot.docs.map(
              item => ({
                id: item.id,
                ...item.data()
              })
            );

          rebuildStudents();
        }
      );

    const unsubGroups =
      onSnapshot(
        BASE(
          db,
          appId,
          COLLECTIONS.GROUPS
        ),
        snapshot => {
          setGroups(
            snapshot.docs
              .map(item => ({
                id: item.id,
                ...item.data()
              }))
              .filter(
                group =>
                  group.active !== false
              )
              .sort((a, b) =>
                (a.name || '').localeCompare(
                  b.name || '',
                  'es'
                )
              )
          );
        }
      );

    const unsubConfig =
      onSnapshot(
        DOC(
          db,
          appId,
          'config',
          'institution'
        ),
        snapshot => {
          if (
            snapshot.exists()
          ) {
            setInstitutionConfig(
              snapshot.data()
            );
          }
        }
      );

    return () => {
      unsubPeople();
      unsubProfiles();
      unsubAssignments();
      unsubGroups();
      unsubConfig();
    };
  }, [db, appId]);

  // ============================================================
  // CONFIGURACIÓN
  // ============================================================

  const levels = useMemo(() => {
    if (
      !Array.isArray(
        institutionConfig?.levels
      )
    ) {
      return [];
    }

    return institutionConfig.levels.map(
      (level, index) =>
        typeof level === 'string'
          ? {
              id: level
                .toLowerCase()
                .replace(
                  /[^a-z0-9]+/g,
                  '_'
                ),
              name: level
            }
          : {
              id:
                level?.id ||
                `nivel_${index + 1}`,

              name:
                level?.name ||
                level?.label ||
                `Nivel ${index + 1}`
            }
    );
  }, [institutionConfig]);

  const turns = useMemo(() => {
    if (
      !Array.isArray(
        institutionConfig?.turns
      )
    ) {
      return [];
    }

    return institutionConfig.turns.map(
      (turn, index) =>
        typeof turn === 'string'
          ? {
              id: turn
                .toLowerCase()
                .replace(
                  /[^a-z0-9]+/g,
                  '_'
                ),
              name: turn
            }
          : {
              id:
                turn?.id ||
                `turno_${index + 1}`,

              name:
                turn?.name ||
                turn?.label ||
                `Turno ${index + 1}`
            }
    );
  }, [institutionConfig]);

  const journeys =
    useMemo(() => {
      if (
        !Array.isArray(
          institutionConfig?.scheduleTypes
        )
      ) {
        return [];
      }

      return institutionConfig.scheduleTypes.map(
        (item, index) =>
          typeof item === 'string'
            ? {
                id: item
                  .toLowerCase()
                  .replace(
                    /[^a-z0-9]+/g,
                    '_'
                  ),
                name: item
              }
            : {
                id:
                  item?.id ||
                  `jornada_${index + 1}`,

                name:
                  item?.name ||
                  item?.label ||
                  `Jornada ${index + 1}`
              }
      );
    }, [institutionConfig]);

  // ============================================================
  // FILTROS
  // ============================================================

  const filteredStudents = useMemo(() => {
    const searchValue =
      normalizeText(search);

    return students.filter(student => {
      const assignment =
        getCurrentAssignment(student);

      const group =
        assignment
          ? getGroup(
              assignment.groupId
            )
          : null;

      // ----------------------------------------
      // ESTADO
      // ----------------------------------------

      const active =
        student.active !== false;

      if (
        filters.status === 'active' &&
        !active
      ) {
        return false;
      }

      if (
        filters.status === 'inactive' &&
        active
      ) {
        return false;
      }

      // ----------------------------------------
      // BÚSQUEDA GLOBAL
      // ----------------------------------------

   if (searchValue) {
  const placements =
    getPlacementsWithNames(
      assignment
    );

  const groupsForStudent =
    placements
      .map(
        placement =>
          placement.group?.name
      )
      .filter(Boolean);

  const turnNamesForStudent =
    placements
      .map(
        placement =>
          placement.turn?.name
      )
      .filter(Boolean);

  const searchable = [
    student.firstName,
    student.lastName,
    student.fullName,
    student.dni,
    student.address,
    student.phone,
    student.email,
    student.healthInsurance,
    student.originSchool,
    student.motherName,
    student.fatherName,
    student.emergencyContact,
    student.city,

    ...groupsForStudent,
    ...turnNamesForStudent
  ]
    .filter(Boolean)
    .map(normalizeText);

  if (
    !searchable.some(value =>
      value.includes(searchValue)
    )
  ) {
    return false;
  }
}
      // ----------------------------------------
      // NIVEL
      // ----------------------------------------

      if (
        filters.level !== 'all' &&
        student.level !==
          filters.level
      ) {
        return false;
      }

      // ----------------------------------------
      // GRUPO
      // ----------------------------------------

      if (
  filters.group !== 'all' &&
  !getPlacementGroupIds(
    assignment
  ).includes(filters.group)
) {
  return false;
}

      // ----------------------------------------
      // JORNADA
      // ----------------------------------------

      if (
        filters.journey !== 'all' &&
        assignment?.scheduleType !==
          filters.journey
      ) {
        return false;
      }

      // ----------------------------------------
      // TURNO
      // ----------------------------------------

      if (
        filters.turn !== 'all'
      ) {
       const hasTurn =
  getPlacementTurnIds(
    assignment
  ).includes(filters.turn);

        if (!hasTurn) {
          return false;
        }
      }

      // ----------------------------------------
      // GÉNERO
      // ----------------------------------------

      if (
        filters.gender !== 'all' &&
        student.gender !==
          filters.gender
      ) {
        return false;
      }

      return true;
    });
  }, [
    students,
    groups,
    search,
    filters,
    turns
  ]);

  // ============================================================
  // ESTADÍSTICAS
  // ============================================================

  const stats = useMemo(() => {
    const activeStudents =
      students.filter(
        student =>
          student.active !== false
      );

    const byLevel = {};
    const byTurn = {};
    const byJourney = {};

    activeStudents.forEach(
      student => {
        const assignment =
          getCurrentAssignment(
            student
          );

        const level =
          student.level ||
          'Sin nivel';

        byLevel[level] =
          (byLevel[level] || 0) + 1;

        const journey =
          assignment?.scheduleType ||
          'Sin jornada';

        byJourney[journey] =
          (byJourney[journey] || 0) + 1;

        getPlacementTurnIds(
  assignment
).forEach(turnId => {
          const label =
            turns.find(
              turn =>
                turn.id === turnId
            )?.name ||
            turnId;

          byTurn[label] =
            (byTurn[label] || 0) + 1;
        });
      }
    );

    return {
      total: activeStudents.length,
      assigned: activeStudents.filter(
        student =>
          getCurrentAssignment(
            student
          )
      ).length,
      unassigned:
        activeStudents.filter(
          student =>
            !getCurrentAssignment(
              student
            )
        ).length,
      byLevel,
      byTurn,
      byJourney
    };
  }, [students, turns]);

  // ============================================================
  // ABRIR ESTUDIANTE DESDE EXTERIOR
  // ============================================================

  useEffect(() => {
    if (!initStudentId) return;

    const student =
      students.find(
        item =>
          item.id === initStudentId
      );

    if (student) {
      setViewingStudent(student);
    }
  }, [
    initStudentId,
    students
  ]);
useEffect(() => {
  if (
    !db ||
    !appId ||
    !showBitacora ||
    !viewingStudent?.personId
  ) {
    return;
  }

  setLoadingBitacora(true);

  const unsubscribe =
    onSnapshot(
      BASE(
        db,
        appId,
        COLLECTIONS.STUDENT_BITACORA
      ),
      snapshot => {
        const entries =
          snapshot.docs
            .map(doc => ({
              id: doc.id,
              ...doc.data()
            }))
            .filter(
              entry =>
                entry.studentId ===
                viewingStudent.personId
            )
            .sort(
              (a, b) =>
                new Date(
                  b.date || 0
                ) -
                new Date(
                  a.date || 0
                )
            );

        setBitacoraEntries(entries);
        setLoadingBitacora(false);
      }
    );

  return unsubscribe;
}, [
  db,
  appId,
  showBitacora,
  viewingStudent?.personId
]);
  
  // ============================================================
  // NUEVO / EDITAR
  // ============================================================

  const openNew = () => {
    setEditingStudent({
      isNew: true,
      firstName: '',
      lastName: '',
      dni: '',
      birthDate: '',
      gender: '',
      level: '',
      address: '',
      phone: '',
      email: '',
      city: '',
      healthInsurance: '',
      emergencyContact: '',
      motherName: '',
      motherContact: '',
      fatherName: '',
      fatherContact: '',
      photoUrl: '',
      driveFolderUrl: '',
      cudNumber: '',
      cudExpiration: '',
      notes: ''
    });

    setShowForm(true);
  };

  const openEdit = student => {
    setEditingStudent({
      ...student,
      isNew: false
    });

    setShowForm(true);
  };

  // ============================================================
  // GUARDAR ESTUDIANTE
  // ============================================================

 const handleSave = async event => {
  console.log('CENTRA → CLICK EN GUARDAR');

  event.preventDefault();

  const form = new FormData(event.currentTarget);

  const data = Object.fromEntries(
    form.entries()
  );

  console.log(
    'CENTRA → datos del formulario:',
    data
  );

  const firstName = String(
    data.firstName || ''
  ).trim();

  const lastName = String(
    data.lastName || ''
  ).trim();

  if (!firstName || !lastName) {
    alert(
      'Necesitamos nombre y apellido.'
    );

    return;
  }

  setSaving(true);

  try {
    console.log(
      'CENTRA → iniciando guardado de estudiante'
    );

    // ----------------------------------------
    // ID DE PERSONA
    // ----------------------------------------

    let personId =
      editingStudent?.personId;

    if (!personId) {
      personId = crypto.randomUUID();
    }

    console.log(
      'CENTRA → personId:',
      personId
    );

    // ----------------------------------------
    // FOTO
    // ----------------------------------------

  // ----------------------------------------
// FOTO → BASE64 COMPRIMIDA
// ----------------------------------------

// ----------------------------------------
// FOTO → BASE64 COMPRIMIDA
// ----------------------------------------

const photoFile =
  form.get('photoFile');

if (
  photoFile &&
  photoFile instanceof File &&
  photoFile.size > 0
) {
  console.log(
    'CENTRA → comprimiendo foto...'
  );

  const compressedPhoto =
    await new Promise(
      (resolve, reject) => {
        const reader =
          new FileReader();

        reader.onload = event => {
          const img =
            new Image();

          img.onload = () => {
            const MAX_SIZE = 500;

            let width =
              img.width;

            let height =
              img.height;

            if (
              width > MAX_SIZE ||
              height > MAX_SIZE
            ) {
              if (
                width > height
              ) {
                height =
                  Math.round(
                    height *
                    (MAX_SIZE / width)
                  );

                width =
                  MAX_SIZE;
              } else {
                width =
                  Math.round(
                    width *
                    (MAX_SIZE / height)
                  );

                height =
                  MAX_SIZE;
              }
            }

            const canvas =
              document.createElement(
                'canvas'
              );

            canvas.width =
              width;

            canvas.height =
              height;

            const ctx =
              canvas.getContext(
                '2d'
              );

            ctx.drawImage(
              img,
              0,
              0,
              width,
              height
            );

            const dataUrl =
              canvas.toDataURL(
                'image/jpeg',
                0.7
              );

            resolve(dataUrl);
          };

          img.onerror = reject;

          img.src =
            event.target.result;
        };

        reader.onerror =
          reject;

        reader.readAsDataURL(
          photoFile
        );
      }
    );

  data.photoUrl =
    compressedPhoto;

  console.log(
    'CENTRA → foto comprimida correctamente'
  );

  console.log(
    'CENTRA → tamaño foto:',
    Math.round(
      compressedPhoto.length / 1024
    ),
    'KB'
  );
}

    // ----------------------------------------
    // TIMESTAMP
    // ----------------------------------------

    const now =
      serverTimestamp();

    // ----------------------------------------
    // PERSONA
    // ----------------------------------------

    await setDoc(
      DOC(
        db,
        appId,
        COLLECTIONS.PEOPLE,
        personId
      ),
      {
        firstName,
        lastName,

        fullName:
          `${firstName} ${lastName}`.trim(),

        type: 'student',

        active:
          data.active !== 'false',

        updatedAt: now,

        ...(editingStudent?.isNew
          ? {
              createdAt: now
            }
          : {})
      },
      {
        merge: true
      }
    );

    console.log(
      'CENTRA → people guardado correctamente'
    );

    // ----------------------------------------
    // PERFIL DE ESTUDIANTE
    // ----------------------------------------

    await setDoc(
      DOC(
        db,
        appId,
        COLLECTIONS.STUDENT_PROFILES,
        personId
      ),
      {
        personId,

        firstName,
        lastName,

        fullName:
          `${firstName} ${lastName}`.trim(),

        dni:
          data.dni || '',

        birthDate:
          data.birthDate || '',

        gender:
          data.gender || '',

        level:
          data.level || '',

        address:
          data.address || '',

        city:
          data.city || '',

        phone:
          data.phone || '',

        email:
          data.email || '',

        motherName:
          data.motherName || '',

        motherContact:
          data.motherContact || '',

        fatherName:
          data.fatherName || '',

        fatherContact:
          data.fatherContact || '',

        emergencyContact:
          data.emergencyContact || '',

        healthInsurance:
          data.healthInsurance || '',

        cudNumber:
          data.cudNumber || '',

        cudExpiration:
          data.cudExpiration || '',

        photoUrl:
          data.photoUrl || '',

        driveFolderUrl:
          String(data.driveFolderUrl || '').trim(),

        updatedAt: now,

        ...(editingStudent?.isNew
          ? {
              createdAt: now
            }
          : {})
      },
      {
        merge: true
      }
    );

    console.log(
      'CENTRA → perfil de estudiante guardado correctamente'
    );

      // ----------------------------------------
    // ASIGNACIÓN
    // ----------------------------------------

    // La asignación de grupos desde el legajo
    // corresponde solamente a Escuela.
    //
    // Centro de día:
    // los talleres/grupos se gestionan desde GruposView
    // y solamente se reflejan aquí.
    //
    // Consultorios:
    // no utilizan esta lógica de grupos.

    if (institutionMode === 'school') {

      const oldAssignment =
        editingStudent?.isNew
          ? null
          : getCurrentAssignment(
              editingStudent
            );

      const scheduleType =
        data.scheduleType || '';

      const selectedJourney =
        journeys.find(
          journey =>
            journey.id ===
            scheduleType
        );

      const selectedJourneyName =
        normalizeText(
          selectedJourney?.name || ''
        );

      const isDouble =
        selectedJourneyName.includes(
          'doble'
        ) ||
        selectedJourneyName.includes(
          'completa'
        );

      const morningTurn =
        turns.find(
          turn =>
            normalizeText(
              turn.name
            ).includes('manana')
        ) ||
        turns[0] ||
        null;

      const afternoonTurn =
        turns.find(
          turn =>
            normalizeText(
              turn.name
            ).includes('tarde')
        ) ||
        turns[1] ||
        null;

      let placements = [];


      // Jornada doble
      if (isDouble) {

        if (
          data.morningGroupId &&
          morningTurn
        ) {

          placements.push({
            groupId:
              data.morningGroupId,

            turnId:
              morningTurn.id
          });

        }


        if (
          data.afternoonGroupId &&
          afternoonTurn
        ) {

          placements.push({
            groupId:
              data.afternoonGroupId,

            turnId:
              afternoonTurn.id
          });

        }

      }


      // Jornada simple
      else {

        if (
          data.simpleGroupId &&
          data.simpleTurnId
        ) {

          placements.push({
            groupId:
              data.simpleGroupId,

            turnId:
              data.simpleTurnId
          });

        }

      }


      // ----------------------------------------
      // COMPARACIÓN
      // ----------------------------------------

      const normalizePlacementsForCompare =
        value =>
          [...(value || [])]
            .map(
              placement => ({
                groupId:
                  placement.groupId,

                turnId:
                  placement.turnId
              })
            )
            .sort(
              (a, b) =>
                `${a.turnId}-${a.groupId}`.localeCompare(
                  `${b.turnId}-${b.groupId}`
                )
            );


      const oldPlacements =
        getPlacements(
          oldAssignment
        );


      const changedAssignment =
        oldAssignment?.scheduleType !==
          scheduleType ||
        JSON.stringify(
          normalizePlacementsForCompare(
            oldPlacements
          )
        ) !==
          JSON.stringify(
            normalizePlacementsForCompare(
              placements
            )
          );


      // ----------------------------------------
      // GUARDAR ASIGNACIÓN
      // ----------------------------------------

      if (changedAssignment) {

        if (oldAssignment) {

          await closeStudentGroupAssignment(
            db,
            appId,
            oldAssignment.id
          );

        }


        if (
          placements.length > 0
        ) {

          await createStudentGroupAssignment(
            db,
            appId,
            {
              studentId:
                personId,

              placements,

              scheduleType
            }
          );

        }

      }

    }

    console.log(
      'CENTRA → estudiante guardado correctamente'
    );

    setShowForm(false);
    setEditingStudent(null);

  } catch (error) {

    console.error(
      'CENTRA → ERROR AL GUARDAR ESTUDIANTE',
      error
    );

    console.error(
      'Código Firebase:',
      error?.code
    );

    console.error(
      'Mensaje Firebase:',
      error?.message
    );

    alert(
  `No se pudo guardar el ${personLabel}.\n\n${
    error?.code || ''
  }\n${
    error?.message || error
  }`
);
  } finally {

    setSaving(false);

  }
};

  // ============================================================
  // ESTADO
  // ============================================================

const toggleActive = async student => {
  const newActive =
    student.active === false;

  const action = newActive
    ? 'reactivar'
    : 'dar de baja';

  const confirmed = window.confirm(
    newActive
      ? `¿Querés reactivar a ${student.fullName}?`
      : `¿Querés dar de baja a ${student.fullName}?`
  );

  if (!confirmed) return;

  try {
    await setDoc(
      DOC(
        db,
        appId,
        COLLECTIONS.PEOPLE,
        student.personId
      ),
      {
        active: newActive,
        status: newActive
          ? 'active'
          : 'inactive',
        ...(newActive
          ? {}
          : {
              deactivatedAt:
                serverTimestamp()
            }),
        updatedAt:
          serverTimestamp()
      },
      {
        merge: true
      }
    );

    // Actualizar inmediatamente la pantalla
    setStudents(prev =>
      prev.map(item =>
        item.personId === student.personId
          ? {
              ...item,
              active: newActive,
              status: newActive
                ? 'active'
                : 'inactive'
            }
          : item
      )
    );

    setViewingStudent(prev =>
      prev
        ? {
            ...prev,
            active: newActive,
            status: newActive
              ? 'active'
              : 'inactive'
          }
        : prev
    );

    console.log(
      `CENTRA → estudiante ${action}do correctamente`
    );

    // Si se da de baja, cerramos su asignación actual
    if (!newActive) {
      const currentAssignment =
        getCurrentAssignment(student);

      if (currentAssignment) {
        await closeStudentGroupAssignment(
          db,
          appId,
          currentAssignment.id
        );
      }
    }

  } catch (error) {
    console.error(
      'Error actualizando estado:',
      error
    );

    alert(
      `No se pudo ${action} al estudiante.\n\n${
        error?.message || error
      }`
    );
  }
};

  // ============================================================
  // RENDER
  // ============================================================

  return (
    <div className="flex flex-col h-full bg-slate-50 overflow-hidden">

      {/* ======================================================
          ENCABEZADO
      ====================================================== */}

      <div className="bg-white border-b border-slate-200 px-3 sm:px-4 md:px-6 py-3 sm:py-4 shrink-0">

        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">

          <div>
            <div className="flex items-center gap-3">

              <div className="w-11 h-11 rounded-2xl bg-violet-100 text-violet-700 flex items-center justify-center">
                <GraduationCap size={24} />
              </div>

              <div>
              <h2 className="text-xl md:text-2xl font-black text-slate-900">
  {personLabelPluralCapitalized}
</h2>

                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">
  {personSectionSubtitle}
</p>
              </div>

            </div>
          </div>

          <div className="flex w-full lg:w-auto items-stretch sm:items-center gap-2">

            <button
              type="button"
              onClick={() =>
                setShowStats(
                  value => !value
                )
              }
              className={`flex-1 sm:flex-none justify-center px-3 py-3 sm:py-2.5 rounded-xl font-black text-xs flex items-center gap-2 transition ${
                showStats
                  ? 'bg-violet-600 text-white'
                  : 'bg-violet-50 text-violet-700 hover:bg-violet-100'
              }`}
            >
              <BarChart3 size={17} />
              Estadísticas
            </button>

            <button
              type="button"
              onClick={openNew}
              className="flex-1 sm:flex-none justify-center px-4 py-3 sm:py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-black text-xs flex items-center gap-2 shadow-lg shadow-violet-200 transition"
            >
             <Plus size={18} />
Nuevo {personLabel}
            </button>

          </div>
        </div>

        {/* BUSCADOR */}

        <div className="mt-4 flex flex-col md:flex-row gap-2">

          <div className="relative flex-1">

            <Search
              size={19}
              className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
            />

            <input
              value={search}
              onChange={event =>
                setSearch(
                  event.target.value
                )
              }
              placeholder="Buscar por nombre, DNI, dirección, teléfono, email, grupo..."
              className="w-full pl-11 pr-4 py-3.5 bg-slate-50 border border-slate-200 rounded-2xl outline-none focus:border-violet-400 focus:ring-4 focus:ring-violet-100 transition text-sm font-semibold text-slate-700"
            />

            {search && (
              <button
                type="button"
                onClick={() =>
                  setSearch('')
                }
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <X size={17} />
              </button>
            )}

          </div>

          <button
            type="button"
            onClick={() =>
              setShowFilters(
                value => !value
              )
            }
            className={`px-4 py-3.5 rounded-2xl border font-black text-xs flex items-center justify-center gap-2 transition ${
              showFilters
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white border-slate-200 text-slate-600 hover:border-violet-300'
            }`}
          >
            <Filter size={17} />
            Filtros
          </button>

        </div>

        {/* FILTROS */}

        {showFilters && (
          <div className="mt-3 p-4 bg-slate-50 rounded-2xl border border-slate-200">

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">

              
              <div className="flex bg-slate-100 rounded-xl p-1 gap-1">

  <button
    type="button"
    onClick={() =>
      setFilters(prev => ({
        ...prev,
        status: 'active'
      }))
    }
    className={`px-3 py-2 rounded-lg text-[10px] font-black uppercase transition ${
      filters.status === 'active'
        ? 'bg-white text-violet-700 shadow-sm'
        : 'text-slate-400'
    }`}
  >
    Activos
    <span className="ml-1">
      {students.filter(
        student =>
          student.active !== false
      ).length}
    </span>
  </button>

  <button
    type="button"
    onClick={() =>
      setFilters(prev => ({
        ...prev,
        status: 'inactive'
      }))
    }
    className={`px-3 py-2 rounded-lg text-[10px] font-black uppercase transition ${
      filters.status === 'inactive'
        ? 'bg-white text-red-600 shadow-sm'
        : 'text-slate-400'
    }`}
  >
    Bajas
    <span className="ml-1">
      {students.filter(
        student =>
          student.active === false
      ).length}
    </span>
  </button>

</div>

              <select
                value={filters.level}
                onChange={event =>
                  setFilters(prev => ({
                    ...prev,
                    level:
                      event.target.value
                  }))
                }
                className="p-3 bg-white rounded-xl border border-slate-200 text-xs font-bold"
              >
                <option value="all">
                  Todos los niveles
                </option>

                {[
                  ...new Set(
                    students
                      .map(
                        student =>
                          student.level
                      )
                      .filter(Boolean)
                  )
                ]
                  .sort((a, b) =>
                    String(a).localeCompare(
                      String(b),
                      'es'
                    )
                  )
                  .map(level => (
                    <option
                      key={level}
                      value={level}
                    >
                      {level}
                    </option>
                  ))}
              </select>

              <select
                value={filters.group}
                onChange={event =>
                  setFilters(prev => ({
                    ...prev,
                    group:
                      event.target.value
                  }))
                }
                className="p-3 bg-white rounded-xl border border-slate-200 text-xs font-bold"
              >
                <option value="all">
                  Todos los grupos
                </option>

                {groups.map(group => (
                  <option
                    key={group.id}
                    value={group.id}
                  >
                    {group.name}
                  </option>
                ))}
              </select>

              <select
                value={filters.journey}
                onChange={event =>
                  setFilters(prev => ({
                    ...prev,
                    journey:
                      event.target.value
                  }))
                }
                className="p-3 bg-white rounded-xl border border-slate-200 text-xs font-bold"
              >
                <option value="all">
                  Todas las jornadas
                </option>

                {journeys.map(journey => (
                  <option
                    key={journey.id}
                    value={journey.id}
                  >
                    {journey.name}
                  </option>
                ))}
              </select>

              <select
                value={filters.turn}
                onChange={event =>
                  setFilters(prev => ({
                    ...prev,
                    turn:
                      event.target.value
                  }))
                }
                className="p-3 bg-white rounded-xl border border-slate-200 text-xs font-bold"
              >
                <option value="all">
                  Todos los turnos
                </option>

                {turns.map(turn => (
                  <option
                    key={turn.id}
                    value={turn.id}
                  >
                    {turn.name}
                  </option>
                ))}
              </select>

              <select
                value={filters.gender}
                onChange={event =>
                  setFilters(prev => ({
                    ...prev,
                    gender:
                      event.target.value
                  }))
                }
                className="p-3 bg-white rounded-xl border border-slate-200 text-xs font-bold"
              >
                <option value="all">
                  Todos
                </option>
                <option value="F">
                  Mujer
                </option>
                <option value="M">
                  Varón
                </option>
                <option value="X">
                  Otro
                </option>
              </select>

            </div>

            <div className="flex justify-end mt-3">

              <button
                type="button"
                onClick={() =>
                  setFilters({
                    status: 'active',
                    level: 'all',
                    group: 'all',
                    turn: 'all',
                    journey: 'all',
                    gender: 'all'
                  })
                }
                className="text-[10px] font-black uppercase text-slate-400 hover:text-violet-600"
              >
                Limpiar filtros
              </button>

            </div>

          </div>
        )}

      </div>

      {/* ======================================================
          ESTADÍSTICAS
      ====================================================== */}

      {showStats && (
        <div className="px-4 md:px-6 pt-4 shrink-0">

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">

            <StatCard
              label={`${personLabelPluralCapitalized} activos`}
              value={stats.total}
              icon={<Users size={18} />}
            />

            <StatCard
              label="Con grupo"
              value={stats.assigned}
              icon={<CheckCircle2 size={18} />}
              positive
            />

            <StatCard
              label="Sin asignación"
              value={stats.unassigned}
              icon={<AlertCircle size={18} />}
              warning
            />

            <StatCard
              label="Resultados actuales"
              value={filteredStudents.length}
              icon={<Filter size={18} />}
            />

          </div>

          <div className="grid lg:grid-cols-3 gap-3 mt-3">

            <StatsList
              title="Por nivel"
              data={stats.byLevel}
            />

            <StatsList
              title="Por jornada"
              data={stats.byJourney}
            />

            <StatsList
              title="Por turno"
              data={stats.byTurn}
            />

          </div>

        </div>
      )}

      {/* ======================================================
          LISTADO
      ====================================================== */}

      <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 md:p-6">

        {loading ? (
          <div className="h-full flex items-center justify-center">

            <div className="text-center">

              <div className="w-12 h-12 rounded-full border-4 border-violet-100 border-t-violet-600 animate-spin mx-auto" />

              <p className="mt-4 text-xs font-black uppercase tracking-widest text-slate-400">
                Cargando {personLabelPlural}...
              </p>

            </div>

          </div>
        ) : filteredStudents.length === 0 ? (

          <div className="h-full flex items-center justify-center">

            <div className="max-w-md text-center">

              <div className="w-20 h-20 mx-auto rounded-3xl bg-slate-100 flex items-center justify-center text-slate-300">
                <UserRound size={40} />
              </div>

              <h3 className="mt-5 text-xl font-black text-slate-800">
                No encontramos {personLabelPlural}
              </h3>

              <p className="mt-2 text-sm text-slate-400 font-medium">
                Probá con otra búsqueda o modificá los filtros.
              </p>

            </div>

          </div>

        ) : (

          <div className="grid grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3 gap-3">

           {filteredStudents.map(student => {
              const assignment = getCurrentAssignment(student);
              const placements = getPlacementsWithNames(assignment);

              // Todos los talleres/grupos únicos (con su turno si tiene)
              const placementTags = placements
                .filter(p => p.group?.name)
                .map(p => ({
                  key: `${p.group.id}-${p.turn?.id || 'sin-turno'}`,
                  groupName: p.group.name,
                  turnName: p.turn?.name || ''
                }))
                .filter(
                  (item, index, arr) =>
                    index ===
                    arr.findIndex(
                      other =>
                        other.groupName === item.groupName &&
                        other.turnName === item.turnName
                    )
                );

              const turnLabels = [
                ...new Set(getTurnLabels(assignment))
              ];

              const age = calculateAge(student.birthDate);
              const active = student.active !== false;

              return (
                <article
                  key={student.id}
                  className="bg-white border border-slate-200 rounded-2xl hover:border-violet-300 hover:shadow-md transition-all min-w-0"
                >
                  <div className="p-3 sm:p-4 flex items-center gap-3 sm:gap-4 min-w-0">
                    {/* FOTO */}
                    <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl overflow-hidden bg-violet-50 border border-violet-100 shrink-0">
                      {student.photoUrl ? (
                        <img
                          src={student.photoUrl}
                          alt={student.fullName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-violet-300">
                          <User size={25} />
                        </div>
                      )}
                    </div>

                    {/* DATOS */}
                    <button
                      type="button"
                      onClick={() => setViewingStudent(student)}
                      className="flex-1 min-w-0 text-left"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-black text-sm sm:text-base text-slate-800 leading-snug break-words">
                          {[student.lastName, student.firstName].filter(Boolean).join(', ') || 'Legajo sin nombre'}
                        </h3>

                        {!active && (
                          <span className="px-2 py-0.5 rounded-full bg-red-50 text-red-600 border border-red-100 text-[8px] font-black uppercase">
                            Inactivo
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1">
                        {student.dni && (
                          <span className="text-[10px] text-slate-400 font-bold">
                            DNI {student.dni}
                          </span>
                        )}

                        {age !== null && (
                          <span className="text-[10px] text-slate-400 font-bold">
                            {age} años
                          </span>
                        )}

                        {student.level && (
                          <span className="text-[10px] text-slate-400 font-bold">
                            {student.level}
                          </span>
                        )}
                      </div>
                    </button>

                    {/* ASIGNACIÓN (TODOS LOS TALLERES / GRUPOS) */}
                    <div className="hidden md:flex max-w-[380px] flex-col items-end gap-1.5">
                      {placementTags.length > 0 ? (
                        <>
                          <div className="flex flex-wrap justify-end gap-1">
                            {placementTags.map(item => (
                              <span
                                key={item.key}
                                className="px-2 py-0.5 rounded-lg bg-violet-50 border border-violet-100 text-violet-800 text-[9px] font-black"
                              >
                                {item.groupName}
                                {item.turnName ? ` (${item.turnName})` : ''}
                              </span>
                            ))}
                          </div>

                          <div className="flex flex-wrap justify-end gap-1">
                            {placementTags.length > 1 && (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[8px] font-black uppercase">
                                {placementTags.length}{' '}
                                {institutionMode === 'day_center'
                                  ? 'talleres'
                                  : 'grupos'}
                              </span>
                            )}

                            {getScheduleName(assignment) && (
                              <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-600 text-[8px] font-black uppercase">
                                {getScheduleName(assignment)}
                              </span>
                            )}
                          </div>
                        </>
                      ) : (
                        <span className="text-[10px] font-black text-amber-600 uppercase">
                          Sin asignación
                        </span>
                      )}
                    </div>

                    {/* ACCIONES */}
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        title="Editar"
                        onClick={() => openEdit(student)}
                        className="p-2.5 rounded-xl text-slate-400 hover:text-violet-600 hover:bg-violet-50 transition"
                      >
                        <Edit3 size={17} />
                      </button>

                      <button
                        type="button"
                        title="Ver legajo"
                        onClick={() => setViewingStudent(student)}
                        className="p-2.5 rounded-xl text-slate-400 hover:text-violet-600 hover:bg-violet-50 transition"
                      >
                        <ChevronRight size={18} />
                      </button>
                    </div>
                  </div>

                  {/* MOBILE ASIGNACIÓN */}
                  <div className="md:hidden px-3 sm:px-4 pb-3 sm:pb-4">
                    {placementTags.length > 0 ? (
                      <div className="px-3 py-2.5 rounded-xl bg-violet-50 border border-violet-100">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[9px] font-black uppercase tracking-widest text-violet-500">
                            {institutionMode === 'day_center'
                              ? `Talleres asignados (${placementTags.length})`
                              : 'Asignación'}
                          </p>
                          {turnLabels.length > 0 && (
                            <span className="text-[8px] font-black uppercase text-violet-500">
                              {turnLabels.join(' · ')}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {placementTags.map(item => (
                            <span
                              key={item.key}
                              className="px-2.5 py-1 rounded-lg bg-white border border-violet-100 text-[10px] font-black text-violet-900"
                            >
                              {item.groupName}
                              {item.turnName ? ` · ${item.turnName}` : ''}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="px-3 py-2.5 rounded-xl bg-amber-50 border border-amber-100 text-[9px] font-black uppercase text-amber-600">
                        Sin asignación de{' '}
                        {institutionMode === 'day_center' ? 'taller' : 'grupo'}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}

          </div>
        )}

      </div>

      {/* ======================================================
          MODAL LEGAJO
      ====================================================== */}

     {showBitacora &&
  viewingStudent && (
    <BitacoraModal
      student={viewingStudent}
      entries={bitacoraEntries}
      loading={loadingBitacora}
      institutionConfig={institutionConfig}
      onClose={() =>
        setShowBitacora(false)
      }
      db={db}
      appId={appId}
      user={user}
    />
  )}
      {viewingStudent && (
       <StudentDetailModal
  student={students.find(s => s.id === viewingStudent.id) || viewingStudent}
  groups={groups}
  levels={levels}
  turns={turns}
  journeys={journeys}
  institutionConfig={institutionConfig}
  onClose={() =>
    setViewingStudent(null)
  }
 onEdit={() => {
  // El formulario se monta por encima del legajo para evitar un cierre intermedio.
  openEdit(viewingStudent);
}}
  onToggleActive={() =>
    toggleActive(
      viewingStudent
    )
  }
  onBitacora={() =>
    setShowBitacora(true)
  }
/>
      )}

      {/* ======================================================
          MODAL NUEVO / EDITAR
      ====================================================== */}

      {showForm &&
        editingStudent && (
          <StudentFormModal
            key={editingStudent.personId || (editingStudent.isNew ? 'nuevo-legajo' : editingStudent.id)}
            student={editingStudent}
            groups={groups}
             levels={levels}
            turns={turns}
            journeys={journeys}
              institutionConfig={institutionConfig}
            onClose={() => {
              setShowForm(false);
              setEditingStudent(null);
            }}
            onSave={handleSave}
            saving={saving}
          />
        )}

    </div>
  );
}

// ============================================================
// COMPONENTES AUXILIARES
// ============================================================

function StatCard({
  label,
  value,
  icon,
  positive,
  warning
}) {
 
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-3">

      <div
        className={`w-10 h-10 rounded-xl flex items-center justify-center ${
          positive
            ? 'bg-emerald-50 text-emerald-600'
            : warning
            ? 'bg-amber-50 text-amber-600'
            : 'bg-violet-50 text-violet-600'
        }`}
      >
        {icon}
      </div>

      <div>
        <p className="text-2xl font-black text-slate-900 leading-none">
          {value}
        </p>

        <p className="text-[9px] font-black uppercase tracking-wider text-slate-400 mt-1">
          {label}
        </p>
      </div>

    </div>
  );
}

function StatsList({
  title,
  data
}) {
  const entries =
    Object.entries(data)
      .sort((a, b) => b[1] - a[1]);

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4">

      <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-3">
        {title}
      </h4>

      <div className="space-y-2">

        {entries.length === 0 ? (
          <p className="text-xs text-slate-400">
            Sin datos.
          </p>
        ) : (
          entries.map(
            ([label, value]) => (
              <div
                key={label}
                className="flex items-center justify-between gap-3"
              >
                <span className="text-xs font-bold text-slate-600 truncate">
                  {label}
                </span>

                <span className="text-xs font-black text-violet-700">
                  {value}
                </span>
              </div>
            )
          )
        )}

      </div>

    </div>
  );
}
function printStudentFile(
  student,
  placementsList,
  journey,
  levelName,
  institutionConfig
) {
  const institutionMode =
    institutionConfig?.institutionMode || 'school';

  const personLabel =
    institutionMode === 'day_center'
      ? 'concurrente'
      : institutionMode === 'clinic'
      ? 'paciente'
      : 'estudiante';

  const escapeHtml = value =>
    String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');

  const age = calculateAge(student.birthDate);

  const primary =
    institutionConfig?.primaryColor || '#6d28d9';

  const secondary =
    institutionConfig?.secondaryColor || '#f97316';

  const background =
    institutionConfig?.backgroundColor || '#f8fafc';

  const textColor =
    institutionConfig?.textColor || '#1e293b';

  const institutionName =
    institutionConfig?.institutionName || 'Mi Institución';

  const institutionShortName =
    institutionConfig?.institutionShortName || institutionName;

  const logoUrl = institutionConfig?.logoUrl || '';
  const address = institutionConfig?.address || '';
  const phone = institutionConfig?.phone || '';
  const email = institutionConfig?.email || '';
  const website = institutionConfig?.website || '';
  const city = institutionConfig?.city || '';
  const province = institutionConfig?.province || '';

  const documentHeader =
    institutionConfig?.document?.header || '';

  const documentFooter =
    institutionConfig?.document?.footer || '';

  const showLogo =
    institutionConfig?.document?.showLogo !== false;

  const statusText =
    student.active === false ? 'BAJA' : 'ACTIVO';

  const statusColor =
    student.active === false ? '#b91c1c' : '#15803d';

  const statusBackground =
    student.active === false ? '#fee2e2' : '#dcfce7';

  const fullAddress = [address, city, province]
    .filter(Boolean)
    .join(' · ');

  const contactLine = [phone, email, website]
    .filter(Boolean)
    .join(' · ');

  const assignmentsSummary =
    placementsList.length > 0
      ? placementsList
          .map(
            p =>
              `${p.groupName || 'Sin grupo'}${
                p.turnName ? ` (${p.turnName})` : ''
              }`
          )
          .join(' · ')
      : 'Sin asignación';

  const printWindow = window.open(
    '',
    '_blank',
    'width=1000,height=900'
  );

  if (!printWindow) {
    alert('El navegador bloqueó la ventana de impresión.');
    return;
  }

  const logoHtml =
    showLogo && logoUrl
      ? `<img src="${escapeHtml(
          logoUrl
        )}" alt="Logo institucional" class="institution-logo" />`
      : '';

  const schoolSectionHtml =
    institutionMode === 'clinic'
      ? ''
      : `
          <div class="section">
            <div class="section-title">
              ${
                institutionMode === 'day_center'
                  ? 'Participación institucional'
                  : 'Escolaridad y asignación'
              }
            </div>
            <div class="assignment-box">
              <div class="assignment-field">
                <div class="field-label">${
                  institutionMode === 'day_center'
                    ? 'Talleres / Grupos'
                    : 'Grupo y turno'
                }</div>
                <div class="field-value">${escapeHtml(assignmentsSummary)}</div>
              </div>
              <div class="assignment-field">
                <div class="field-label">Jornada</div>
                <div class="field-value">${escapeHtml(journey || 'Sin jornada')}</div>
              </div>
              <div class="assignment-field">
                <div class="field-label">Nivel</div>
                <div class="field-value">${escapeHtml(levelName || 'Sin nivel')}</div>
              </div>
            </div>
          </div>
        `;

  printWindow.document.write(`
    <!doctype html>
    <html lang="es">
      <head>
        <meta charset="UTF-8" />
        <title>Legajo - ${escapeHtml(student.lastName)}, ${escapeHtml(student.firstName)}</title>
        <style>
          @page { size: A4 portrait; margin: 8mm; }
          * { box-sizing: border-box; }
          html, body { margin: 0; padding: 0; background: #ffffff; }
          body {
            font-family: Arial, Helvetica, sans-serif;
            color: ${textColor};
            font-size: 10px;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .sheet { width: 100%; max-width: 194mm; margin: 0 auto; }
          .institution-header {
            display: flex; align-items: center; gap: 14px;
            padding: 9px 12px; border-radius: 10px;
            background: linear-gradient(135deg, ${primary}, ${secondary});
            color: white; min-height: 48px; margin-bottom: 12px;
          }
          .institution-logo {
            width: 62px; height: 46px; object-fit: contain;
            background: white; border-radius: 7px; padding: 4px; flex-shrink: 0;
          }
          .institution-text { min-width: 0; flex: 1; }
          .institution-name { font-size: 13px; font-weight: 900; text-transform: uppercase; letter-spacing: .03em; line-height: 1.1; }
          .institution-meta { font-size: 8px; font-weight: 600; opacity: .92; margin-top: 3px; line-height: 1.3; }
          .document-header { font-size: 8px; opacity: .9; margin-top: 3px; }
          .document-title {
            display: flex; justify-content: space-between; align-items: flex-start;
            gap: 12px; padding: 7px 2px 9px; border-bottom: 2px solid ${primary}; margin-bottom: 9px;
          }
          .document-title-left { flex: 1; min-width: 0; }
          .document-kicker { color: ${primary}; font-size: 7px; font-weight: 900; text-transform: uppercase; letter-spacing: .15em; margin-bottom: 3px; }
          .student-name { font-size: 23px; font-weight: 900; line-height: 1; text-transform: uppercase; color: ${textColor}; }
          .student-summary { font-size: 9px; font-weight: 700; color: #64748b; margin-top: 4px; }
          .student-photo {
            width: 62px; height: 74px; object-fit: cover; border-radius: 8px;
            border: 2px solid ${primary}; flex-shrink: 0; background: #f1f5f9;
          }
          .student-photo-empty {
            width: 46px; height: 54px; border-radius: 8px; border: 2px solid ${primary};
            background: #f8fafc; display: flex; align-items: center; justify-content: center;
            color: #94a3b8; font-size: 7px; text-align: center; flex-shrink: 0;
          }
          .status {
            display: inline-block; padding: 3px 7px; border-radius: 999px; font-size: 7px;
            font-weight: 900; color: ${statusColor}; background: ${statusBackground}; margin-top: 5px;
          }
          .section { margin-top: 8px; break-inside: avoid; page-break-inside: avoid; }
          .section-title {
            display: flex; align-items: center; gap: 6px; padding: 4px 7px;
            background: ${background}; border-left: 3px solid ${primary}; border-radius: 5px;
            color: ${primary}; font-size: 8px; font-weight: 900; text-transform: uppercase;
            letter-spacing: .05em; margin-bottom: 5px;
          }
          .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5px 8px; }
          .field { min-width: 0; padding: 3px 2px; border-bottom: 1px solid #e2e8f0; }
          .field-label { font-size: 6.5px; font-weight: 900; text-transform: uppercase; letter-spacing: .06em; color: #64748b; line-height: 1.1; }
          .field-value { font-size: 8.5px; font-weight: 700; color: ${textColor}; margin-top: 2px; line-height: 1.15; word-break: break-word; white-space: pre-wrap; }
          .full { grid-column: 1 / -1; }
          .assignment-box {
            display: grid; grid-template-columns: 1.4fr 1fr 1fr; gap: 6px; padding: 7px;
            border: 1px solid ${primary}; border-radius: 7px;
            background: linear-gradient(135deg, ${primary}12, ${secondary}10);
          }
          .assignment-field { padding: 4px 6px; background: rgba(255,255,255,.78); border-radius: 5px; }
          .family-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 7px; }
          .family-card { border: 1px solid #e2e8f0; border-radius: 6px; padding: 5px 7px; }
          .footer {
            margin-top: 10px; padding-top: 6px; border-top: 1px solid #e2e8f0;
            display: flex; justify-content: space-between; gap: 12px; color: #64748b; font-size: 6.5px; line-height: 1.3;
          }
          .footer-right { text-align: right; }
          @media print {
            html, body { width: 210mm; min-height: 297mm; }
            .sheet { width: 194mm; max-width: 194mm; }
          }
        </style>
      </head>
      <body>
        <div class="sheet">
          <div class="institution-header">
            ${logoHtml}
            <div class="institution-text">
              <div class="institution-name">${escapeHtml(institutionShortName)}</div>
              ${fullAddress ? `<div class="institution-meta">${escapeHtml(fullAddress)}</div>` : ''}
              ${contactLine ? `<div class="institution-meta">${escapeHtml(contactLine)}</div>` : ''}
              ${documentHeader ? `<div class="document-header">${escapeHtml(documentHeader)}</div>` : ''}
            </div>
          </div>

          <div class="document-title">
            <div class="document-title-left">
              <div class="document-kicker">${escapeHtml(institutionName)} · Legajo del ${personLabel}</div>
              <div class="student-name">${escapeHtml(student.lastName)}, ${escapeHtml(student.firstName)}</div>
              <div class="student-summary">
                ${student.dni ? `DNI ${escapeHtml(student.dni)}` : ''}
                ${age !== null ? ` · ${age} años` : ''}
              </div>
              <div class="status">${statusText}</div>
            </div>
            ${
              student.photoUrl
                ? `<img src="${escapeHtml(student.photoUrl)}" alt="Foto del ${personLabel}" class="student-photo" />`
                : `<div class="student-photo-empty">SIN FOTO</div>`
            }
          </div>

          <div class="section">
            <div class="section-title">Datos personales</div>
            <div class="grid">
              <div class="field">
                <div class="field-label">DNI</div>
                <div class="field-value">${escapeHtml(student.dni || 'Sin datos')}</div>
              </div>
              <div class="field">
                <div class="field-label">Fecha de nacimiento</div>
                <div class="field-value">${student.birthDate ? escapeHtml(formatDate(student.birthDate)) : 'Sin datos'}</div>
              </div>
              <div class="field">
                <div class="field-label">Edad</div>
                <div class="field-value">${age !== null ? `${age} años` : 'Sin datos'}</div>
              </div>
              <div class="field">
                <div class="field-label">Género</div>
                <div class="field-value">${escapeHtml(student.gender || 'Sin datos')}</div>
              </div>
              <div class="field">
                <div class="field-label">Dirección</div>
                <div class="field-value">${escapeHtml(student.address || 'Sin datos')}</div>
              </div>
              <div class="field">
                <div class="field-label">Localidad</div>
                <div class="field-value">${escapeHtml(student.city || 'Sin datos')}</div>
              </div>
              <div class="field">
                <div class="field-label">Teléfono</div>
                <div class="field-value">${escapeHtml(student.phone || 'Sin datos')}</div>
              </div>
              <div class="field">
                <div class="field-label">Email</div>
                <div class="field-value">${escapeHtml(student.email || 'Sin datos')}</div>
              </div>
            </div>
          </div>

          ${schoolSectionHtml}

          <div class="section">
            <div class="section-title">Salud y documentación</div>
            <div class="grid">
              <div class="field">
                <div class="field-label">Obra social / prepaga</div>
                <div class="field-value">${escapeHtml(student.healthInsurance || 'Sin datos')}</div>
              </div>
              <div class="field">
                <div class="field-label">CUD</div>
                <div class="field-value">${escapeHtml(student.cudNumber || 'No registrado')}</div>
              </div>
              <div class="field">
                <div class="field-label">Vencimiento CUD</div>
                <div class="field-value">${escapeHtml(student.cudExpiration ? formatDate(student.cudExpiration) : 'Sin datos')}</div>
              </div>
              <div class="field">
                <div class="field-label">Contacto de emergencia</div>
                <div class="field-value">${escapeHtml(student.emergencyContact || 'Sin datos')}</div>
              </div>
            </div>
          </div>

          <div class="section">
            <div class="section-title">Familia y contacto</div>
            <div class="family-grid">
              <div class="family-card">
                <div class="field-label">Adulto responsable 1</div>
                <div class="field-value">
                  ${escapeHtml(student.motherName || 'Sin datos')}
                  ${student.motherContact ? `<br>${escapeHtml(student.motherContact)}` : ''}
                </div>
              </div>
              <div class="family-card">
                <div class="field-label">Adulto responsable 2</div>
                <div class="field-value">
                  ${escapeHtml(student.fatherName || 'Sin datos')}
                  ${student.fatherContact ? `<br>${escapeHtml(student.fatherContact)}` : ''}
                </div>
              </div>
              <div class="family-card full">
                <div class="field-label">Contacto de emergencia</div>
                <div class="field-value">${escapeHtml(student.emergencyContact || 'Sin datos')}</div>
              </div>
            </div>
          </div>

          <div class="section">
            <div class="section-title">Observaciones</div>
            <div class="field full">
              <div class="field-value">${escapeHtml(student.notes || 'Sin observaciones')}</div>
            </div>
          </div>

          <div class="footer">
            <div>${escapeHtml(institutionName)}${fullAddress ? ` · ${escapeHtml(fullAddress)}` : ''}</div>
            <div class="footer-right">
              ${documentFooter ? `${escapeHtml(documentFooter)}<br>` : ''}
              Legajo generado el ${new Date().toLocaleDateString('es-AR')}
            </div>
          </div>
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
}
// ============================================================
// DETALLE
// ============================================================

function StudentDetailModal({
  student,
  groups,
  turns,
  journeys,
  onClose,
  institutionConfig,
  onEdit,
  onToggleActive,
  levels,
  onBitacora
}) {
  const assignment =
    student?.groupAssignments?.find(
      item => item.status === 'active' && !item.validTo
    ) || null;

  const institutionMode =
    institutionConfig?.institutionMode || 'school';

  const personLabel =
    institutionMode === 'day_center'
      ? 'concurrente'
      : institutionMode === 'clinic'
      ? 'paciente'
      : 'estudiante';

  const driveFolderUrl = String(student?.driveFolderUrl || '').trim();
  const safeDriveFolderUrl = /^https?:\/\//i.test(driveFolderUrl)
    ? driveFolderUrl
    : '';

  const rawPlacements =
    Array.isArray(assignment?.placements) && assignment.placements.length > 0
      ? assignment.placements
      : assignment?.groupId
      ? (Array.isArray(assignment?.turnIds) && assignment.turnIds.length > 0
          ? assignment.turnIds
          : ['']
        ).map(turnId => ({
          groupId: assignment.groupId,
          turnId
        }))
      : [];

  const findTurn = turnId => {
    if (!turnId) return null;
    return (
      turns.find(t => t.id === turnId) ||
      turns.find(t => normalizeText(t.name) === normalizeText(turnId)) ||
      turns[Number(String(turnId).replace(/\D/g, '')) - 1] ||
      null
    );
  };

  const placementsList = rawPlacements
    .map(p => {
      const grp = groups.find(item => item.id === p.groupId);
      const grpTurns =
        Array.isArray(grp?.turnIds) && grp.turnIds.length > 0
          ? grp.turnIds
          : grp?.turnId
          ? [grp.turnId]
          : [];
      const effectiveTurnId =
        grpTurns.length === 1
          ? grpTurns[0]
          : p.turnId && (grpTurns.length === 0 || grpTurns.includes(p.turnId))
          ? p.turnId
          : grpTurns[0] || p.turnId || '';

      return {
        ...p,
        turnId: effectiveTurnId,
        groupName: grp?.name || '',
        turnName: findTurn(effectiveTurnId)?.name || ''
      };
    })
    .filter(p => p.groupName)
    .filter(
      (item, index, arr) =>
        index ===
        arr.findIndex(
          other =>
            other.groupId === item.groupId &&
            other.turnName === item.turnName
        )
    );

  const turnLabels = [
    ...new Set(placementsList.map(p => p.turnName).filter(Boolean))
  ];

  const journey =
    turnLabels.length > 1
      ? journeys.find(j => {
          const n = normalizeText(j.name);
          return n.includes('doble') || n.includes('completa');
        })?.name || 'Doble jornada'
      : turnLabels.length === 1
      ? journeys.find(j => {
          const n = normalizeText(j.name);
          return !n.includes('doble') && !n.includes('completa');
        })?.name ||
        journeys.find(item => item.id === assignment?.scheduleType)?.name ||
        'Jornada simple'
      : journeys.find(item => item.id === assignment?.scheduleType)?.name ||
        assignment?.scheduleType ||
        '';

  const levelName =
    levels.find(item => item.id === student.level)?.name ||
    student.level ||
    'Sin nivel';

  const handlePrint = () => {
    printStudentFile(
      student,
      placementsList,
      journey,
      levelName,
      institutionConfig
    );
  };

  return (
    <div className="fixed inset-0 z-[300] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4">
      <div className="bg-white rounded-t-[24px] sm:rounded-[28px] w-full max-w-3xl h-[96dvh] sm:h-auto sm:max-h-[92vh] overflow-hidden shadow-2xl flex flex-col">
        <div className="px-4 sm:px-6 py-3 sm:py-5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-violet-100 flex items-center justify-center text-violet-600 shrink-0 overflow-hidden">
              {student.photoUrl ? (
                <img
                  src={student.photoUrl}
                  alt=""
                  className="w-full h-full object-cover rounded-2xl"
                />
              ) : (
                <User size={22} />
              )}
            </div>

            <div>
              <h3 className="text-base sm:text-xl font-black text-slate-900 leading-tight">
                {student.lastName}, {student.firstName}
              </h3>

              <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                Legajo del {personLabel}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-100 text-slate-500 hover:text-red-500"
          >
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 min-h-0 p-3 sm:p-6 overflow-y-auto overscroll-contain space-y-3 sm:space-y-4">
          <div className="grid md:grid-cols-3 gap-3">
            <InfoBox label="DNI" value={student.dni || 'Sin datos'} />

            <InfoBox
              label="Nacimiento"
              value={
                student.birthDate
                  ? `${formatDate(student.birthDate)} · ${calculateAge(
                      student.birthDate
                    )} años`
                  : 'Sin datos'
              }
            />

            <InfoBox label="Nivel" value={levelName} />
          </div>

          <section className="bg-slate-50 rounded-2xl p-4 border border-slate-200">
            <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-3">
              Contacto
            </h4>

            <div className="grid md:grid-cols-2 gap-3">
              <ContactLine
                icon={<MapPin size={15} />}
                label="Dirección"
                value={student.address || 'Sin datos'}
              />

              <ContactLine
                icon={<Phone size={15} />}
                label="Teléfono"
                value={student.phone || 'Sin datos'}
              />

              <ContactLine
                icon={<Mail size={15} />}
                label="Email"
                value={student.email || 'Sin datos'}
              />

              <ContactLine
                icon={<User size={15} />}
                label="Contacto de emergencia"
                value={student.emergencyContact || 'Sin datos'}
              />
            </div>
          </section>

          {safeDriveFolderUrl && (
            <section className="rounded-2xl border border-blue-200 bg-blue-50/60 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h4 className="text-[10px] font-black uppercase tracking-widest text-blue-700">
                  Carpeta digital
                </h4>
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

          <section className="bg-violet-50 rounded-2xl p-4 border border-violet-100 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex w-full lg:w-auto items-stretch sm:items-center gap-2">
                <GraduationCap size={16} className="text-violet-600" />
                <h4 className="text-[10px] font-black uppercase tracking-widest text-violet-500">
                  {institutionMode === 'day_center'
                    ? `Talleres / grupos asignados (${placementsList.length})`
                    : 'Asignación actual'}
                </h4>
              </div>

              {journey && (
                <span className="px-2.5 py-1 rounded-full bg-white border border-violet-200 text-[10px] font-black text-violet-700">
                  {journey}
                </span>
              )}
            </div>

            {placementsList.length > 0 ? (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  {placementsList.map(item => (
                    <div
                      key={`${item.groupId}-${item.turnId || 'sin-turno'}`}
                      className="px-3 py-2 rounded-xl bg-white border border-violet-200 shadow-sm flex items-center gap-2"
                    >
                      <span className="text-xs font-black text-slate-800">
                        {item.groupName}
                      </span>
                      {item.turnName && (
                        <span className="px-2 py-0.5 rounded-md bg-violet-50 text-[9px] font-extrabold uppercase text-violet-600">
                          {item.turnName}
                        </span>
                      )}
                    </div>
                  ))}
                </div>

                {turnLabels.length > 0 && (
                  <div className="grid md:grid-cols-2 gap-3">
                    <InfoBox
                      label="Turnos / franjas"
                      value={turnLabels.join(' · ')}
                    />
                    <InfoBox
                      label="Jornada"
                      value={journey || 'Sin jornada'}
                    />
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2 text-amber-700 font-bold text-sm">
                <AlertCircle size={17} />
                El {personLabel} no tiene una asignación actual.
              </div>
            )}
          </section>

          <div className="grid md:grid-cols-2 gap-3">
            <InfoBox
              label="Obra social"
              value={student.healthInsurance || 'No registrada'}
            />

            <InfoBox
              label="CUD"
              value={student.cudNumber || 'No registrado'}
            />
          </div>

          {(student.motherName || student.fatherName) && (
            <section className="bg-white rounded-2xl border border-slate-200 p-4">
              <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-3">
                Familia
              </h4>

              <div className="grid md:grid-cols-2 gap-4">
                <ContactLine
                  icon={<User size={15} />}
                  label="Adulto responsable 1"
                  value={`${student.motherName || 'Sin nombre'}${
                    student.motherContact ? ` · ${student.motherContact}` : ''
                  }`}
                />

                <ContactLine
                  icon={<User size={15} />}
                  label="Adulto responsable 2"
                  value={`${student.fatherName || 'Sin nombre'}${
                    student.fatherContact ? ` · ${student.fatherContact}` : ''
                  }`}
                />
              </div>
            </section>
          )}
        </div>

        {isModuleEnabled(institutionConfig, 'studentFileActions') && (
          <div className="p-3 sm:p-4 border-t border-slate-100 bg-white flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2 shrink-0">
            {(institutionConfig?.document?.studentFileActions?.toggleActive ?? true) !== false && (
              <button
                type="button"
                onClick={onToggleActive}
                className={`px-4 py-2.5 rounded-xl font-black text-xs ${
                  student.active === false
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-red-50 text-red-600'
                }`}
              >
                {student.active === false
                  ? `Reactivar ${personLabel}`
                  : 'Marcar como inactivo'}
              </button>
            )}

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-stretch gap-2 sm:ml-auto">
              {(institutionConfig?.document?.studentFileActions?.edit ?? true) !== false && (
                <button
                  type="button"
                  onClick={onEdit}
                  className="px-3 sm:px-4 py-3 sm:py-2.5 rounded-xl bg-violet-600 text-white font-black text-xs flex items-center justify-center gap-2"
                >
                  <Edit3 size={16} />
                  Editar legajo
                </button>
              )}

              {(institutionConfig?.document?.studentFileActions?.bitacora ?? true) !== false && (
                <button
                  type="button"
                  onClick={() => onBitacora()}
                  className="px-3 sm:px-4 py-3 sm:py-2.5 rounded-xl bg-emerald-50 text-emerald-700 font-black text-xs flex items-center justify-center gap-2 hover:bg-emerald-100"
                >
                  <BookOpen size={16} />
                  Bitácora
                </button>
              )}

              {(institutionConfig?.document?.studentFileActions?.print ?? true) !== false && (
                <button
                  type="button"
                  onClick={handlePrint}
                  className="px-3 sm:px-4 py-3 sm:py-2.5 rounded-xl bg-slate-100 text-slate-700 font-black text-xs flex items-center justify-center gap-2 hover:bg-slate-200"
                >
                  <Printer size={16} />
                  Imprimir legajo
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
function InfoBox({
  label,
  value
}) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-3">

      <p className="text-[8px] font-black uppercase tracking-widest text-slate-400">
        {label}
      </p>

      <p className="text-sm font-black text-slate-700 mt-1">
        {value}
      </p>

    </div>
  );
}

function ContactLine({
  icon,
  label,
  value
}) {
  return (
    <div className="flex items-start gap-2">

      <div className="mt-0.5 text-violet-500">
        {icon}
      </div>

      <div className="min-w-0">

        <p className="text-[8px] font-black uppercase tracking-widest text-slate-400">
          {label}
        </p>

        <p className="text-xs font-bold text-slate-700 break-words">
          {value}
        </p>

      </div>

    </div>
  );
}
const printBitacora = (
  student,
  entries,
  institutionConfig
) => {
  const escapeHtml = value =>
    String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');

  const institutionMode =
    institutionConfig?.institutionMode || 'school';

  const personLabel =
    institutionMode === 'day_center'
      ? 'concurrente'
      : institutionMode === 'clinic'
      ? 'paciente'
      : 'estudiante';

  const primary =
    institutionConfig?.primaryColor ||
    '#6d28d9';

  const secondary =
    institutionConfig?.secondaryColor ||
    '#f97316';

  const background =
    institutionConfig?.backgroundColor ||
    '#f8fafc';

  const institutionName =
    institutionConfig?.institutionName ||
    'Mi Institución';

  const logoUrl =
    institutionConfig?.logoUrl ||
    '';

  const address =
    [
      institutionConfig?.address,
      institutionConfig?.city,
      institutionConfig?.province
    ]
      .filter(Boolean)
      .join(' · ');

  const contact =
    [
      institutionConfig?.phone,
      institutionConfig?.email,
      institutionConfig?.website
    ]
      .filter(Boolean)
      .join(' · ');

  // Fecha y hora exactas en que se genera la impresión.
  const printedAt = new Date();
  const printedDate = printedAt.toLocaleDateString('es-AR');
  const printedTime = printedAt.toLocaleTimeString('es-AR', {
    hour: '2-digit',
    minute: '2-digit'
  });

  // Datos disponibles del legajo. Los campos vacíos no se imprimen.
  const age = calculateAge(student?.birthDate);

  const studentFields = [
    ['DNI', student?.dni],
    [
      'Fecha de nacimiento',
      student?.birthDate ? formatDate(student.birthDate) : ''
    ],
    ['Edad', age !== null ? `${age} años` : ''],
    ['Género', student?.gender],
    ['Nivel', student?.level],
    ['Dirección', student?.address],
    ['Localidad', student?.city],
    ['Teléfono', student?.phone],
    ['Correo electrónico', student?.email],
    ['Obra social', student?.healthInsurance],
    ['Número de CUD', student?.cudNumber],
    [
      'Vencimiento del CUD',
      student?.cudExpiration ? formatDate(student.cudExpiration) : ''
    ],
    [
      'Referentes familiares',
      [student?.motherName, student?.fatherName].filter(Boolean).join(' · ')
    ],
    [
      'Contactos familiares',
      [student?.motherContact, student?.fatherContact].filter(Boolean).join(' · ')
    ],
    ['Contacto de emergencia', student?.emergencyContact]
  ].filter(([, value]) =>
    value !== null &&
    value !== undefined &&
    String(value).trim() !== ''
  );

  const studentFieldsHtml =
    studentFields.length > 0
      ? studentFields
          .map(
            ([label, value]) => `
              <div class="student-field">
                <div class="field-label">${escapeHtml(label)}</div>
                <div class="field-value">${escapeHtml(value)}</div>
              </div>
            `
          )
          .join('')
      : `
          <div class="student-field student-field-empty">
            No hay otros datos personales cargados en el legajo.
          </div>
        `;

  const printWindow =
    window.open(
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

  printWindow.document.write(`
    <!doctype html>

    <html lang="es">
      <head>

        <meta charset="UTF-8" />

        <title>
          Bitácora -
          ${escapeHtml(student?.lastName)},
          ${escapeHtml(student?.firstName)}
        </title>

        <style>

          @page {
            size: A4 portrait;
            margin: 10mm;
          }

          * {
            box-sizing: border-box;
          }

          html,
          body {
            width: 100%;
            margin: 0;
            padding: 0;
          }

          body {
            font-family:
              Arial,
              Helvetica,
              sans-serif;

            color: #1e293b;

            font-size: 10px;

            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }

          .page-content {
            width: 100%;
          }

          .header {
            display: flex;
            align-items: center;
            gap: 12px;

            padding: 10px 12px;

            border-radius: 9px;

            background:
              linear-gradient(
                135deg,
                ${primary},
                ${secondary}
              );

            color: white;

            margin-bottom: 12px;
          }

          .logo {
            width: 55px;
            height: 42px;

            object-fit: contain;
            flex-shrink: 0;

            background: white;
            padding: 4px;
            border-radius: 6px;
          }

          .institution-block {
            min-width: 0;
          }

          .institution {
            font-size: 13px;
            font-weight: 900;
            text-transform: uppercase;
            overflow-wrap: anywhere;
          }

          .institution-meta {
            font-size: 7px;
            margin-top: 3px;
            opacity: .9;
            line-height: 1.35;
            overflow-wrap: anywhere;
          }

          .title-row {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 12px;
            margin: 2px 0 9px;
          }

          .title {
            color: ${primary};
            font-size: 19px;
            font-weight: 900;
            text-transform: uppercase;
          }

          .print-date {
            flex-shrink: 0;
            text-align: right;
            color: #475569;
            font-size: 8px;
            line-height: 1.45;
          }

          .print-date strong {
            display: block;
            color: ${primary};
            font-size: 7px;
            text-transform: uppercase;
            letter-spacing: .06em;
          }

          .student-panel {
            border: 1px solid #cbd5e1;
            border-radius: 8px;
            padding: 9px 10px;
            margin-bottom: 12px;
            break-inside: avoid;
            page-break-inside: avoid;
          }

          .student-heading {
            padding-bottom: 7px;
            margin-bottom: 7px;
            border-bottom: 1px solid #e2e8f0;
          }

          .student-label {
            color: ${primary};
            font-size: 7px;
            font-weight: 900;
            text-transform: uppercase;
            letter-spacing: .1em;
            margin-bottom: 3px;
          }

          .student-name {
            color: #1e293b;
            font-size: 14px;
            line-height: 1.2;
            font-weight: 900;
            text-transform: uppercase;
            overflow-wrap: anywhere;
          }

          .student-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            column-gap: 14px;
            row-gap: 7px;
          }

          .student-field {
            min-width: 0;
            overflow-wrap: anywhere;
          }

          .field-label {
            color: #64748b;
            font-size: 6.5px;
            line-height: 1.2;
            font-weight: 900;
            text-transform: uppercase;
            letter-spacing: .04em;
          }

          .field-value {
            color: #1e293b;
            font-size: 8px;
            line-height: 1.3;
            font-weight: 600;
            margin-top: 2px;
            white-space: pre-wrap;
            overflow-wrap: anywhere;
            word-break: break-word;
          }

          .student-field-empty {
            grid-column: 1 / -1;
            color: #64748b;
            font-size: 8px;
          }

          .section-title {
            margin-top: 12px;
            margin-bottom: 7px;
            padding: 5px 8px;
            border-left: 3px solid ${primary};
            background: ${background};
            color: ${primary};
            border-radius: 5px;
            font-size: 8px;
            font-weight: 900;
            text-transform: uppercase;
          }

          .entry {
            margin-top: 8px;
            padding: 9px 10px;
            border: 1px solid #e2e8f0;
            border-radius: 7px;

            /* Permite que una nota larga continúe en la página siguiente. */
            break-inside: auto;
            page-break-inside: auto;
          }

          .entry-top {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 10px;
            break-inside: avoid;
            page-break-inside: avoid;
          }

          .entry-type {
            color: ${primary};
            font-size: 8px;
            font-weight: 900;
            text-transform: uppercase;
            overflow-wrap: anywhere;
          }

          .entry-date {
            color: #64748b;
            font-size: 7px;
            font-weight: 700;
            white-space: nowrap;
            flex-shrink: 0;
          }

          .entry-text {
            margin-top: 6px;
            font-size: 9px;
            line-height: 1.45;

            /* Mantiene saltos de párrafo y corta textos muy largos. */
            white-space: pre-wrap;
            overflow-wrap: anywhere;
            word-break: break-word;
            hyphens: auto;
            orphans: 2;
            widows: 2;
          }

          .entry-author {
            margin-top: 6px;
            font-size: 7px;
            color: #64748b;
            overflow-wrap: anywhere;
          }

          .footer {
            margin-top: 12px;
            border-top: 1px solid #e2e8f0;
            padding-top: 6px;
            color: #64748b;
            font-size: 7px;
          }

          @media print {
            .entry {
              break-inside: auto;
              page-break-inside: auto;
            }

            .entry-text {
              break-inside: auto;
              page-break-inside: auto;
            }
          }

        </style>

      </head>

      <body>

        <div class="page-content">

          <div class="header">

            ${
              logoUrl
                ? `
                  <img
                    src="${escapeHtml(logoUrl)}"
                    class="logo"
                    alt="Logo"
                  />
                `
                : ''
            }

            <div class="institution-block">

              <div class="institution">
                ${escapeHtml(institutionName)}
              </div>

              ${
                address
                  ? `
                    <div class="institution-meta">
                      ${escapeHtml(address)}
                    </div>
                  `
                  : ''
              }

              ${
                contact
                  ? `
                    <div class="institution-meta">
                      ${escapeHtml(contact)}
                    </div>
                  `
                  : ''
              }

            </div>

          </div>

          <div class="title-row">
            <div class="title">Bitácora</div>
            <div class="print-date">
              <strong>Fecha de impresión</strong>
              ${escapeHtml(printedDate)} · ${escapeHtml(printedTime)} hs
            </div>
          </div>

          <div class="student-panel">
            <div class="student-heading">
              <div class="student-label">
                Datos del ${escapeHtml(personLabel)}
              </div>
              <div class="student-name">
                ${escapeHtml(student?.lastName)}, ${escapeHtml(student?.firstName)}
              </div>
            </div>

            <div class="student-grid">
              ${studentFieldsHtml}
            </div>
          </div>

          <div class="section-title">
            Registros
          </div>

          ${
            !entries || entries.length === 0
              ? `
                <div class="entry">
                  No hay registros en la bitácora.
                </div>
              `
              : entries
                  .map(
                    entry => `
                      <div class="entry">

                        <div class="entry-top">

                          <div class="entry-type">
                            ${escapeHtml(entry.type || 'Registro')}
                          </div>

                          <div class="entry-date">
                            ${escapeHtml(formatDate(entry.date))}
                          </div>

                        </div>

                        <div class="entry-text">${escapeHtml(entry.text || '')}</div>

                        <div class="entry-author">
                          Registrado por:
                          ${escapeHtml(entry.author || 'Usuario')}
                        </div>

                      </div>
                    `
                  )
                  .join('')
          }

          <div class="footer">
            ${escapeHtml(institutionName)}
            · Bitácora impresa el ${escapeHtml(printedDate)} a las
            ${escapeHtml(printedTime)} hs
          </div>

        </div>

        <script>
          window.addEventListener(
            'load',
            function() {
              setTimeout(
                function() {
                  window.print();
                },
                300
              );
            }
          );
        </script>

      </body>
    </html>
  `);

  printWindow.document.close();
};
// ============================================================
// FORMULARIO
// ============================================================

function BitacoraModal({
  student,
  entries,
  loading,
  onClose,
  db,
  appId,
  institutionConfig,
  user
}) {
  const BITACORA_INCIDENT_TYPES = [
    {
      label: 'Trabajó muy bien',
      emoji: '🌟',
      severity: 'positive',
      className:
        'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
    },
    {
      label: 'Buena disposición',
      emoji: '😊',
      severity: 'positive',
      className:
        'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
    },
    {
      label: 'Logro / aprendizaje',
      emoji: '🏆',
      severity: 'positive',
      className:
        'bg-teal-50 border-teal-200 text-teal-800 hover:bg-teal-100'
    },
    {
      label: 'Participación',
      emoji: '🙌',
      severity: 'positive',
      className:
        'bg-cyan-50 border-cyan-200 text-cyan-800 hover:bg-cyan-100'
    },
    {
      label: 'Crisis / desregulación',
      emoji: '😭',
      severity: 'medium',
      className:
        'bg-orange-50 border-orange-200 text-orange-800 hover:bg-orange-100'
    },
    {
      label: 'Conflicto / agresión',
      emoji: '✊',
      severity: 'high',
      className:
        'bg-red-50 border-red-200 text-red-800 hover:bg-red-100'
    },
    {
      label: 'Fuga / intento',
      emoji: '🏃',
      severity: 'high',
      className:
        'bg-red-50 border-red-200 text-red-800 hover:bg-red-100'
    },
    {
      label: 'Ausentismo',
      emoji: '🏠',
      severity: 'medium',
      className:
        'bg-blue-50 border-blue-200 text-blue-800 hover:bg-blue-100'
    }
  ];

  const [text, setText] = useState('');
  // El editor comienza visible, como en la primera versión.
  // Puede ocultarse y volver a abrirse, como en la segunda versión.
  const [isWriting, setIsWriting] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingEntry, setEditingEntry] = useState(null);
  const [editingText, setEditingText] = useState('');

  const canAddBitacora =
    institutionConfig?.document?.bitacoraActions?.add !== false;
  const canPrintBitacora =
    institutionConfig?.document?.bitacoraActions?.print !== false;

  const handlePrint = () => {
    printBitacora(student, entries, institutionConfig);
  };

  // Guarda tanto las notas escritas como los registros rápidos.
  // Unifica la lógica que estaba repetida en las dos versiones.
  const saveEntry = async (type, severity, entryText) => {
    const cleanText = String(entryText ?? type ?? '').trim();
    if (!cleanText) return;

    const targetStudentId = student?.personId || student?.id;
    if (!targetStudentId) {
      alert('No se encontró el identificador de la persona. No se pudo guardar el registro.');
      return;
    }

    setSaving(true);

    try {
      await setDoc(
        doc(
          db,
          'artifacts',
          appId,
          'public',
          'data',
          COLLECTIONS.STUDENT_BITACORA,
          crypto.randomUUID()
        ),
        {
          studentId: targetStudentId,
          date: new Date().toISOString(),
          type: type || 'Nota',
          severity: severity || 'medium',
          text: cleanText,
          author:
            user?.fullName ||
            user?.firstName ||
            'Usuario',
          authorId: user?.id || null,
          createdAt: serverTimestamp()
        }
      );

      setText('');
      setIsWriting(false);
    } catch (error) {
      console.error('Error guardando bitácora:', error);
      alert(
        `No se pudo guardar la bitácora: ${
          error?.message || error
        }`
      );
    } finally {
      setSaving(false);
    }
  };

  // Conserva el registro manual de la primera versión.
  const addEntry = () => {
    saveEntry('Nota', 'medium', text);
  };

  // Conserva los botones de incidentes de la segunda versión.
  const handleQuickIncident = incident => {
    saveEntry(incident.label, incident.severity, incident.label);
  };

  const handleSaveEdit = async () => {
    const clean = editingText.trim();
    if (!editingEntry?.id || !clean) return;

    try {
      await updateDoc(
        doc(
          db,
          'artifacts',
          appId,
          'public',
          'data',
          COLLECTIONS.STUDENT_BITACORA,
          editingEntry.id
        ),
        {
          text: clean,
          updatedAt: serverTimestamp(),
          editedBy: user?.id || null
        }
      );
      setEditingEntry(null);
      setEditingText('');
    } catch (error) {
      console.error('Error editando registro de bitácora:', error);
      alert(`No se pudo editar el registro: ${error?.message || error}`);
    }
  };

  const handleDeleteEntry = async entry => {
    if (!entry?.id) return;
    if (!window.confirm('¿Querés eliminar este registro de la bitácora?')) return;

    try {
      await deleteDoc(
        doc(
          db,
          'artifacts',
          appId,
          'public',
          'data',
          COLLECTIONS.STUDENT_BITACORA,
          entry.id
        )
      );
    } catch (error) {
      console.error('Error eliminando registro de bitácora:', error);
      alert(`No se pudo eliminar el registro: ${error?.message || error}`);
    }
  };

  return (
    <div className="fixed inset-0 z-[500] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-[28px] w-full max-w-2xl max-h-[90vh] overflow-hidden shadow-2xl flex flex-col">
        {/* ENCABEZADO E IMPRESIÓN */}
        <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h3 className="text-xl font-black text-slate-900 uppercase italic">
              Bitácora
            </h3>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mt-1">
              {student.lastName}, {student.firstName}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {canPrintBitacora && (
              <button
                type="button"
                onClick={handlePrint}
                className="px-3 py-2 rounded-xl bg-violet-50 text-violet-700 hover:bg-violet-100 font-black text-xs flex items-center gap-2 transition"
              >
                <Printer size={15} />
                Imprimir
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-100 text-slate-500 hover:text-red-500 transition"
              aria-label="Cerrar bitácora"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* REGISTROS RÁPIDOS Y NOTA ESCRITA */}
        {canAddBitacora && (
          <div className="p-5 border-b border-slate-100 bg-slate-50 shrink-0 space-y-3">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {BITACORA_INCIDENT_TYPES.map(incident => (
                <button
                  type="button"
                  key={incident.label}
                  disabled={saving}
                  onClick={() => handleQuickIncident(incident)}
                  className={`min-h-[74px] rounded-2xl border-2 flex flex-col items-center justify-center gap-1 px-2 py-2.5 transition active:scale-95 disabled:opacity-50 ${incident.className}`}
                >
                  <span className="text-xl leading-none">
                    {incident.emoji}
                  </span>
                  <span className="text-[8px] font-black uppercase tracking-tight text-center leading-tight">
                    {incident.label}
                  </span>
                </button>
              ))}
            </div>

            {isWriting ? (
              <div>
                <textarea
                  autoFocus
                  value={text}
                  onChange={event => setText(event.target.value)}
                  rows={3}
                  placeholder="Escribí una observación o registro..."
                  className="w-full rounded-2xl border border-slate-200 bg-white p-4 text-sm font-medium outline-none focus:border-violet-400 focus:ring-4 focus:ring-violet-100 resize-none"
                />

                <div className="flex gap-2 mt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsWriting(false);
                      setText('');
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-slate-200/70 text-slate-600 font-black text-xs"
                  >
                    Cancelar
                  </button>

                  <button
                    type="button"
                    onClick={addEntry}
                    disabled={saving || !text.trim()}
                    className="flex-[2] py-2.5 rounded-xl bg-violet-600 text-white font-black text-xs disabled:opacity-40 flex items-center justify-center gap-2"
                  >
                    <Plus size={16} />
                    {saving ? 'Guardando...' : 'Agregar registro'}
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setIsWriting(true)}
                className="w-full py-3 rounded-2xl bg-slate-900 text-white text-[10px] font-black uppercase tracking-wider hover:bg-slate-800 transition flex items-center justify-center gap-2"
              >
                <Edit3 size={14} />
                Redactar nota escrita
              </button>
            )}
          </div>
        )}

        {/* LISTADO DE REGISTROS: FECHA, AUTOR, TIPO, NIVEL, TEXTO Y ACCIONES */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          <div className="flex items-center justify-between gap-3 mb-1">
            <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">
              Registros ({entries.length})
            </p>
          </div>

          {loading ? (
            <div className="py-10 text-center text-xs font-black uppercase tracking-widest text-slate-400">
              Cargando bitácora...
            </div>
          ) : entries.length === 0 ? (
            <div className="py-10 text-center border border-dashed border-slate-200 rounded-2xl">
              <BookOpen size={32} className="mx-auto text-slate-300" />
              <p className="mt-3 text-sm font-bold text-slate-400">
                Todavía no hay registros en la bitácora.
              </p>
            </div>
          ) : (
            entries.map(entry => {
              const tone =
                entry.severity === 'positive'
                  ? 'border-emerald-200 bg-emerald-50/70'
                  : entry.severity === 'high'
                  ? 'border-red-200 bg-red-50/70'
                  : 'border-orange-200 bg-orange-50/70';

              const isEditing = editingEntry?.id === entry.id;

              return (
                <div
                  key={entry.id}
                  className={`rounded-2xl border p-4 ${tone}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[9px] font-black uppercase tracking-widest text-violet-700">
                          {entry.type || 'Registro'}
                        </span>
                        <span className="text-[9px] font-bold text-slate-400">
                          {formatDate(entry.date)}
                        </span>
                        <span className="px-2 py-1 rounded-full bg-white/80 text-slate-500 text-[8px] font-black uppercase">
                          {entry.severity || 'medium'}
                        </span>
                      </div>

                      {isEditing ? (
                        <div className="mt-2">
                          <textarea
                            value={editingText}
                            onChange={event => setEditingText(event.target.value)}
                            rows={3}
                            className="w-full p-3 rounded-xl bg-white border border-slate-200 text-sm font-medium outline-none focus:border-violet-400 resize-none"
                          />
                          <div className="flex gap-2 mt-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingEntry(null);
                                setEditingText('');
                              }}
                              className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-500 text-[10px] font-black"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              onClick={handleSaveEdit}
                              disabled={!editingText.trim()}
                              className="px-3 py-1.5 rounded-lg bg-violet-600 text-white text-[10px] font-black disabled:opacity-50"
                            >
                              Guardar cambios
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <p className="mt-2 text-sm text-slate-800 font-bold whitespace-pre-wrap leading-snug">
                            {entry.text || entry.type}
                          </p>
                          <p className="text-[9px] font-bold uppercase text-slate-400 mt-2">
                            Registrado por: {entry.author || 'Usuario'}
                          </p>
                        </>
                      )}
                    </div>

                    {!isEditing && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingEntry(entry);
                            setEditingText(entry.text || '');
                          }}
                          className="p-2 rounded-lg bg-white/80 text-slate-500 hover:text-violet-600 transition"
                          title="Editar registro"
                          aria-label="Editar registro"
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteEntry(entry)}
                          className="p-2 rounded-lg bg-white/80 text-slate-500 hover:text-red-600 transition"
                          title="Eliminar registro"
                          aria-label="Eliminar registro"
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
function StudentFormModal({
  student,
  groups,
  levels,
  turns,
  journeys,
  institutionConfig,
  onClose,
  onSave,
  saving
}) {

  const [photoPreview, setPhotoPreview] =
    useState(student?.photoUrl || '');

  const institutionMode =
    institutionConfig?.institutionMode || 'school';

  const personLabel =
    institutionMode === 'day_center'
      ? 'concurrente'
      : institutionMode === 'clinic'
      ? 'paciente'
      : 'estudiante';

  const personLabelPlural =
    institutionMode === 'day_center'
      ? 'concurrentes'
      : institutionMode === 'clinic'
      ? 'pacientes'
      : 'estudiantes';

  const formSubtitle =
    institutionMode === 'day_center'
      ? 'Datos personales y participación'
      : institutionMode === 'clinic'
      ? 'Datos personales y atención'
      : 'Datos personales y escolaridad';

  const recordSectionTitle =
    institutionMode === 'day_center'
      ? 'Participación y jornada'
      : 'Escolaridad';


  /* =====================================
     FOTO
  ====================================== */

  const handlePhotoChange = event => {
    const file =
      event.target.files?.[0];

    if (!file) return;

    const previewUrl =
      URL.createObjectURL(file);

    setPhotoPreview(previewUrl);
  };


  /* =====================================
     ASIGNACIÓN ACTUAL
  ====================================== */

  const currentAssignment =
    student?.groupAssignments?.find(
      item =>
        item.status === 'active' &&
        !item.validTo
    ) || null;


  const currentPlacements =
    Array.isArray(
      currentAssignment?.placements
    ) &&
    currentAssignment.placements.length > 0
      ? currentAssignment.placements
      : currentAssignment?.groupId
        ? (
            Array.isArray(
              currentAssignment?.turnIds
            )
              ? currentAssignment.turnIds
              : []
          ).map(turnId => ({
            groupId:
              currentAssignment.groupId,
            turnId
          }))
        : [];


  /* =====================================
     JORNADA ACTUAL
  ====================================== */

  const currentJourney =
    currentAssignment?.scheduleType ||
    journeys[0]?.id ||
    '';


  const currentJourneyName =
    journeys.find(
      journey =>
        journey.id ===
        currentJourney
    )?.name || '';


  /* =====================================
     TURNOS
  ====================================== */

  const morningTurn =
    turns.find(
      turn =>
        normalizeText(
          turn.name
        ).includes('manana')
    ) ||
    turns[0] ||
    null;


  const afternoonTurn =
    turns.find(
      turn =>
        normalizeText(
          turn.name
        ).includes('tarde')
    ) ||
    turns[1] ||
    null;


  const currentMorning =
    currentPlacements.find(
      placement =>
        placement.turnId ===
        morningTurn?.id
    );


  const currentAfternoon =
    currentPlacements.find(
      placement =>
        placement.turnId ===
        afternoonTurn?.id
    );


  const currentSimplePlacement =
    currentPlacements[0] ||
    null;


  const currentSimpleTurnId =
    currentSimplePlacement?.turnId ||
    morningTurn?.id ||
    turns[0]?.id ||
    '';


  /* =====================================
     JORNADAS CONFIGURADAS
  ====================================== */

  const simpleJourney =
    journeys.find(
      journey => {

        const name =
          normalizeText(
            journey.name || ''
          );

        return (
          !name.includes('doble') &&
          !name.includes('completa')
        );

      }
    ) ||
    journeys[0] ||
    null;


  const doubleJourney =
    journeys.find(
      journey => {

        const name =
          normalizeText(
            journey.name || ''
          );

        return (
          name.includes('doble') ||
          name.includes('completa')
        );

      }
    ) ||
    null;


  /* =====================================
     ELECCIÓN VISIBLE DE JORNADA
  ====================================== */

  const getInitialJourneyChoice = () => {

    const currentName =
      normalizeText(
        currentJourneyName
      );


    if (
      currentName.includes('doble') ||
      currentName.includes('completa')
    ) {

      return 'double';

    }


    const existingTurn =
      turns.find(
        turn =>
          turn.id ===
          currentSimpleTurnId
      );


    const existingTurnName =
      normalizeText(
        existingTurn?.name || ''
      );


    if (
      existingTurnName.includes('tarde')
    ) {

      return 'simple_afternoon';

    }


    return 'simple_morning';

  };


  const [
    selectedJourneyChoice,
    setSelectedJourneyChoice
  ] = useState(
    getInitialJourneyChoice
  );


  const selectedIsDouble =
    selectedJourneyChoice ===
    'double';


  const selectedJourneyId =
    selectedIsDouble
      ? doubleJourney?.id || ''
      : simpleJourney?.id || '';


  const selectedSimpleTurnId =
    selectedJourneyChoice ===
    'simple_afternoon'
      ? afternoonTurn?.id || ''
      : morningTurn?.id || '';


  /* =====================================
     TALLERES / GRUPOS CENTRO DE DÍA
  ====================================== */

  const findFormTurn = turnId => {
    if (!turnId) return null;
    return (
      turns.find(t => t.id === turnId) ||
      turns.find(t => normalizeText(t.name) === normalizeText(turnId)) ||
      turns[Number(String(turnId).replace(/\D/g, '')) - 1] ||
      null
    );
  };

  const assignedDayCenterGroups =
    currentPlacements
      .map(placement => {
        const group = groups.find(item => item.id === placement.groupId);
        if (!group) return null;

        const grpTurns =
          Array.isArray(group.turnIds) && group.turnIds.length > 0
            ? group.turnIds
            : group.turnId
            ? [group.turnId]
            : [];

        const effectiveTurnId =
          grpTurns.length === 1
            ? grpTurns[0]
            : placement.turnId && (grpTurns.length === 0 || grpTurns.includes(placement.turnId))
            ? placement.turnId
            : grpTurns[0] || placement.turnId || '';

        const turn = findFormTurn(effectiveTurnId);

        return {
          groupId: group.id,
          groupName: group.name,
          turnName: turn?.name || ''
        };
      })
      .filter(Boolean)
      .filter(
        (item, index, array) =>
          index ===
          array.findIndex(
            other =>
              other.groupId === item.groupId &&
              other.turnName === item.turnName
          )
      );

  const dayCenterTurnLabels = [
    ...new Set(assignedDayCenterGroups.map(item => item.turnName).filter(Boolean))
  ];

  const dayCenterAutoJourneyName =
    dayCenterTurnLabels.length > 1
      ? doubleJourney?.name || 'Doble jornada'
      : dayCenterTurnLabels.length === 1
      ? simpleJourney?.name || currentJourneyName || 'Jornada simple'
      : currentJourneyName || '';

  return (
    <div className="fixed inset-0 z-[400] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4">


      {/* =====================================
          MODAL
      ====================================== */}

      <form
        onSubmit={onSave}
        className="bg-white rounded-t-[24px] sm:rounded-[28px] w-full max-w-4xl h-[96dvh] sm:h-[94vh] max-h-[96dvh] sm:max-h-[94vh] flex flex-col overflow-hidden shadow-2xl"
      >


        {/* =====================================
            ENCABEZADO
        ====================================== */}

        <div className="bg-white z-20 shrink-0 px-4 sm:px-6 py-3 sm:py-5 border-b border-slate-100 flex items-center justify-between gap-3">

          <div>

            <h3 className="text-xl font-black text-slate-900">

              {student.isNew
                ? `Nuevo ${personLabel}`
                : `Editar ${personLabel}`}

            </h3>


            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mt-1">

              {formSubtitle}

            </p>

          </div>


          <button
            type="button"
            onClick={onClose}
            className="p-2.5 rounded-xl bg-slate-100 text-slate-500 hover:bg-slate-200 transition"
          >
            <X size={20} />
          </button>

        </div>


        {/* =====================================
            CONTENIDO SCROLLEABLE
        ====================================== */}

        <div className="flex-1 overflow-y-auto overscroll-contain min-h-0 p-3 sm:p-6 space-y-3 sm:space-y-5">


          {/* =====================================
              DATOS PERSONALES
          ====================================== */}

          <section className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-5 shadow-sm">

            <SectionTitle>
              Datos personales
            </SectionTitle>


            <div className="grid md:grid-cols-2 gap-3">


              <Input
                name="firstName"
                label="Nombre"
                defaultValue={
                  student.firstName
                }
                required
              />


              <Input
                name="lastName"
                label="Apellido"
                defaultValue={
                  student.lastName
                }
                required
              />


              {/* FOTO */}

              <div className="md:col-span-2 mt-1">

                <div className="rounded-2xl border border-violet-100 bg-violet-50/50 p-4">

                  <div>

                    <p className="text-[10px] font-black uppercase tracking-widest text-violet-600">
                      Foto
                    </p>

                    <p className="text-xs text-slate-500 mt-1">
                      Subí una foto clara para identificar a la persona.
                    </p>

                  </div>


                  <div className="mt-4 flex items-center gap-4">

                    {photoPreview ? (

                      <img
                        src={photoPreview}
                        alt="Vista previa"
                        className="w-24 h-24 rounded-2xl object-cover border-2 border-white shadow-sm"
                      />

                    ) : (

                      <div className="w-24 h-24 rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-slate-300">

                        <Camera size={28} />

                      </div>

                    )}


                    <div>

                      <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 text-white text-sm font-bold cursor-pointer hover:bg-violet-700 transition shadow-sm">

                        <Camera size={16} />

                        Elegir foto

                        <input
                          type="file"
                          name="photoFile"
                          accept="image/*"
                          className="hidden"
                          onChange={handlePhotoChange}
                        />

                      </label>


                      <p className="text-xs text-slate-400 mt-2">
                        JPG, PNG o WEBP
                      </p>

                    </div>

                  </div>

                </div>

              </div>


              <Input
                name="dni"
                label="DNI"
                defaultValue={
                  student.dni
                }
              />


              <Input
                name="birthDate"
                label="Fecha de nacimiento"
                type="date"
                defaultValue={
                  student.birthDate || ''
                }
              />


              <Select
                name="gender"
                label="Género"
                defaultValue={
                  student.gender ||
                  ''
                }
              >

                <option value="">
                  Seleccionar
                </option>

                <option value="F">
                  Mujer
                </option>

                <option value="M">
                  Varón
                </option>

                <option value="X">
                  Otro
                </option>

              </Select>


              <Select
                name="active"
                label="Estado"
                defaultValue={
                  student.active ===
                  false
                    ? 'false'
                    : 'true'
                }
              >

                <option value="true">
                  Activo
                </option>

                <option value="false">
                  Inactivo
                </option>

              </Select>

            </div>

          </section>


          {/* =====================================
              CONTACTO Y FAMILIA
          ====================================== */}

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">

            <SectionTitle>
              Contacto y familia
            </SectionTitle>


            <div className="grid md:grid-cols-2 gap-3">


              <Input
                name="address"
                label="Dirección"
                defaultValue={
                  student.address
                }
              />


              <Input
                name="city"
                label="Localidad"
                defaultValue={
                  student.city
                }
              />


              <Input
                name="phone"
                label="Teléfono"
                defaultValue={
                  student.phone
                }
              />


              <Input
                name="email"
                label="Email"
                type="email"
                defaultValue={
                  student.email
                }
              />


              <Input
                name="motherName"
                label="Adulto responsable 1"
                defaultValue={
                  student.motherName
                }
              />


              <Input
                name="motherContact"
                label="Contacto responsable 1"
                defaultValue={
                  student.motherContact
                }
              />


              <Input
                name="fatherName"
                label="Adulto responsable 2"
                defaultValue={
                  student.fatherName
                }
              />


              <Input
                name="fatherContact"
                label="Contacto responsable 2"
                defaultValue={
                  student.fatherContact
                }
              />


              <Input
                name="emergencyContact"
                label="Contacto de emergencia"
                defaultValue={
                  student.emergencyContact
                }
              />

            </div>

          </section>


          {/* =====================================
              CARPETA DIGITAL
          ====================================== */}

          <section className="rounded-2xl border border-blue-200 bg-blue-50/50 p-5 shadow-sm">

            <div className="flex items-start gap-3 mb-3">
              <div className="rounded-xl bg-white p-2 text-blue-600">
                <ExternalLink size={18} />
              </div>
              <div>
                <SectionTitle>
                  Carpeta digital
                </SectionTitle>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  Pegá el enlace a la carpeta de Drive donde se guarda la documentación de este {personLabel}.
                </p>
              </div>
            </div>

            <Input
              name="driveFolderUrl"
              label="Enlace a la carpeta de Google Drive"
              type="url"
              defaultValue={student.driveFolderUrl || ''}
              placeholder="https://drive.google.com/drive/folders/..."
            />

          </section>


          {/* =====================================
              SALUD Y DOCUMENTACIÓN
          ====================================== */}

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">

            <SectionTitle>
              Salud y documentación
            </SectionTitle>


            <div className="grid md:grid-cols-2 gap-3">


              <Input
                name="healthInsurance"
                label="Obra social / prepaga"
                defaultValue={
                  student.healthInsurance
                }
              />


              <Input
                name="cudNumber"
                label="Número de CUD"
                defaultValue={
                  student.cudNumber
                }
              />


              <Input
                name="cudExpiration"
                label="Vencimiento CUD"
                type="date"
                defaultValue={
                  student.cudExpiration ||
                  ''
                }
              />

            </div>

          </section>


          {/* =====================================
              ESCUELA
          ====================================== */}

          {institutionMode === 'school' && (

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">

              <SectionTitle>
                {recordSectionTitle}
              </SectionTitle>


              <div className="grid md:grid-cols-2 gap-3">


                <Select
                  name="level"
                  label="Nivel"
                  defaultValue={
                    student.level || ''
                  }
                >

                  <option value="">
                    Seleccionar
                  </option>

                  {levels.map(
                    level => (

                      <option
                        key={level.id}
                        value={level.id}
                      >
                        {level.name}
                      </option>

                    )
                  )}

                </Select>


                {/* TIPO DE JORNADA */}

                <div className="block">

                  <span className="text-[9px] font-black uppercase tracking-widest text-slate-400 ml-1">
                    Tipo de jornada
                  </span>


                  <select
                    value={selectedJourneyChoice}
                    onChange={event =>
                      setSelectedJourneyChoice(
                        event.target.value
                      )
                    }
                    className="mt-1 w-full p-3 rounded-xl bg-slate-50 border border-slate-200 outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100 text-sm font-semibold text-slate-700"
                  >

                    <option value="simple_morning">
                      Simple – mañana
                    </option>

                    <option value="simple_afternoon">
                      Simple – tarde
                    </option>

                    <option
                      value="double"
                      disabled={!doubleJourney}
                    >
                      Doble jornada
                    </option>

                  </select>


                  <input
                    type="hidden"
                    name="scheduleType"
                    value={
                      selectedJourneyId
                    }
                    readOnly
                  />

                </div>

              </div>


              {/* ================================
                  JORNADA SIMPLE
              ================================= */}

              {!selectedIsDouble && (

                <div className="mt-4 p-4 rounded-2xl bg-violet-50 border border-violet-100">

                  <div className="flex items-center gap-2 mb-3">

                    <Clock3
                      size={16}
                      className="text-violet-600"
                    />

                    <div>

                      <p className="text-[10px] font-black uppercase tracking-widest text-violet-600">

                        {selectedJourneyChoice ===
                        'simple_afternoon'
                          ? 'Turno tarde'
                          : 'Turno mañana'}

                      </p>


                      <p className="text-xs font-bold text-slate-500">
                        Elegí el grupo correspondiente.
                      </p>

                    </div>

                  </div>


                  <div className="grid md:grid-cols-2 gap-3">


                    <div className="p-3 rounded-xl bg-white border border-violet-100">

                      <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">
                        Turno
                      </span>


                      <p className="text-sm font-black text-slate-700 mt-1">

                        {selectedJourneyChoice ===
                        'simple_afternoon'
                          ? afternoonTurn?.name ||
                            'Tarde'
                          : morningTurn?.name ||
                            'Mañana'}

                      </p>

                    </div>


                    <div key={selectedJourneyChoice}>

                      <Select
                        name="simpleGroupId"
                        label="Grupo"
                        defaultValue={
                          selectedJourneyChoice ===
                          'simple_afternoon'
                            ? currentAfternoon?.groupId ||
                              ''
                            : currentMorning?.groupId ||
                              ''
                        }
                      >

                        <option value="">
                          Sin asignar
                        </option>


                        {groups.map(
                          group => (

                            <option
                              key={group.id}
                              value={group.id}
                            >
                              {group.name}
                            </option>

                          )
                        )}

                      </Select>

                    </div>

                  </div>


                  <input
                    type="hidden"
                    name="simpleTurnId"
                    value={
                      selectedSimpleTurnId
                    }
                    readOnly
                  />

                </div>

              )}


              {/* ================================
                  DOBLE JORNADA
              ================================= */}

              {selectedIsDouble && (

                <div className="mt-4 space-y-3">


                  {/* MAÑANA */}

                  <div className="p-4 rounded-2xl bg-amber-50 border border-amber-100">

                    <div className="flex items-center gap-2 mb-3">

                      <Clock3
                        size={16}
                        className="text-amber-600"
                      />

                      <div>

                        <p className="text-[10px] font-black uppercase tracking-widest text-amber-600">
                          Turno mañana
                        </p>

                        <p className="text-xs font-bold text-slate-500">
                          Grupo correspondiente al turno mañana.
                        </p>

                      </div>

                    </div>


                    <input
                      type="hidden"
                      name="morningTurnId"
                      value={
                        morningTurn?.id || ''
                      }
                      readOnly
                    />


                    <Select
                      name="morningGroupId"
                      label="Grupo"
                      defaultValue={
                        currentMorning?.groupId ||
                        ''
                      }
                    >

                      <option value="">
                        Sin asignar
                      </option>


                      {groups.map(
                        group => (

                          <option
                            key={group.id}
                            value={group.id}
                          >
                            {group.name}
                          </option>

                        )
                      )}

                    </Select>

                  </div>


                  {/* TARDE */}

                  <div className="p-4 rounded-2xl bg-sky-50 border border-sky-100">

                    <div className="flex items-center gap-2 mb-3">

                      <Clock3
                        size={16}
                        className="text-sky-600"
                      />

                      <div>

                        <p className="text-[10px] font-black uppercase tracking-widest text-sky-600">
                          Turno tarde
                        </p>

                        <p className="text-xs font-bold text-slate-500">
                          Grupo correspondiente al turno tarde.
                        </p>

                      </div>

                    </div>


                    <input
                      type="hidden"
                      name="afternoonTurnId"
                      value={
                        afternoonTurn?.id || ''
                      }
                      readOnly
                    />


                    <Select
                      name="afternoonGroupId"
                      label="Grupo"
                      defaultValue={
                        currentAfternoon?.groupId ||
                        ''
                      }
                    >

                      <option value="">
                        Sin asignar
                      </option>


                      {groups.map(
                        group => (

                          <option
                            key={group.id}
                            value={group.id}
                          >
                            {group.name}
                          </option>

                        )
                      )}

                    </Select>

                  </div>

                </div>

              )}


              {/* RESUMEN */}

              <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200">

                <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">
                  Cómo se guarda
                </p>


                <p className="text-xs font-bold text-slate-600 mt-1">

                  {selectedIsDouble
                    ? 'Mañana y tarde pueden tener grupos diferentes.'
                    : selectedJourneyChoice ===
                      'simple_afternoon'
                    ? 'Jornada simple: se utilizará un grupo del turno tarde.'
                    : 'Jornada simple: se utilizará un grupo del turno mañana.'}

                </p>

              </div>

            </section>

          )}


          {/* =====================================
              CENTRO DE DÍA
          ====================================== */}

          {institutionMode === 'day_center' && (

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">

              <SectionTitle>
                {recordSectionTitle}
              </SectionTitle>


              {/* JORNADA */}

              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4">

                <p className="text-[9px] font-black uppercase tracking-widest text-slate-400">
                  Tipo de jornada
                </p>


                <p className="text-sm font-black text-slate-700 mt-1">

                  {currentAssignment?.scheduleType
                    ? currentJourneyName ||
                      'Jornada configurada'
                    : 'Sin jornada asignada'}

                </p>

              </div>


              {/* TALLERES */}

              <div className="mt-4 rounded-2xl bg-violet-50/60 border border-violet-100 p-4">

                <div>

                  <p className="text-[9px] font-black uppercase tracking-widest text-violet-600">
                    Talleres / grupos asignados
                  </p>


                  <p className="text-xs text-slate-500 mt-1">
                    Esta información se gestiona desde Grupos.
                  </p>

                </div>


                {assignedDayCenterGroups.length > 0 ? (

                  <div className="flex flex-wrap gap-2 mt-4">

                    {assignedDayCenterGroups.map(
                      item => (

                        <div
                          key={`${item.groupId}-${item.turnName}`}
                          className="px-3 py-2 rounded-xl bg-white border border-violet-100 shadow-sm"
                        >

                          <p className="text-xs font-black text-slate-700">
                            {item.groupName}
                          </p>


                          {item.turnName && (

                            <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400 mt-0.5">
                              {item.turnName}
                            </p>

                          )}

                        </div>

                      )
                    )}

                  </div>

                ) : (

                  <div className="mt-4 p-4 rounded-xl bg-white border border-dashed border-slate-200">

                    <p className="text-xs font-bold text-slate-400">
                      Todavía no hay talleres o grupos asignados.
                    </p>

                  </div>

                )}

              </div>


              <div className="mt-3 p-3 rounded-xl bg-amber-50 border border-amber-100">

                <p className="text-[9px] font-black uppercase tracking-widest text-amber-600">
                  Gestión de participación
                </p>


                <p className="text-xs font-bold text-slate-600 mt-1">
                  Los talleres y grupos se asignan desde el módulo Grupos y se reflejan automáticamente en este legajo.
                </p>

              </div>

            </section>

          )}


          {/* =====================================
              CONSULTORIOS
          ====================================== */}

          {institutionMode === 'clinic' && (

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">

              <SectionTitle>
                Atención
              </SectionTitle>


              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">

                <p className="text-xs font-bold text-slate-500">
                  La información de profesionales, especialidades y espacios de atención se gestionará desde el módulo correspondiente.
                </p>

              </div>

            </section>

          )}


          {/* =====================================
              OBSERVACIONES
          ====================================== */}

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">

            <SectionTitle>
              Observaciones
            </SectionTitle>


            <textarea
              name="notes"
              defaultValue={
                student.notes || ''
              }
              rows={4}
              placeholder="Observaciones institucionales..."
              className="w-full p-3 rounded-xl bg-slate-50 border border-slate-200 outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100 text-sm font-medium resize-none"
            />

          </section>

        </div>


        {/* =====================================
            PIE FIJO
        ====================================== */}

        <div className="bg-white border-t border-slate-100 p-3 sm:p-4 grid grid-cols-2 sm:flex gap-2 sm:justify-end shrink-0 z-20">

          <button
            type="button"
            onClick={onClose}
            className="px-3 sm:px-5 py-3 rounded-xl bg-slate-100 text-slate-600 font-black text-xs hover:bg-slate-200 transition"
          >
            Cancelar
          </button>


          <button
            type="submit"
            disabled={saving}
            className="px-3 sm:px-6 py-3 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-black text-xs flex items-center justify-center gap-2 disabled:opacity-60 transition"
          >

            <Save size={16} />

            {saving
              ? 'Guardando...'
              : `Guardar ${personLabel}`}

          </button>

        </div>

      </form>

    </div>
  );
}

function SectionTitle({
  children
}) {
  return (
    <div className="flex items-center gap-2 mb-3">

      <div className="w-1.5 h-4 rounded-full bg-violet-600" />

      <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-500">
        {children}
      </h4>

    </div>
  );
}

function Input({
  label,
  name,
  defaultValue,
  type = 'text',
  required = false,
  placeholder = ''
}) {
  return (
    <label className="block">

      <span className="text-[9px] font-black uppercase tracking-widest text-slate-400 ml-1">
        {label}
      </span>

      <input
        name={name}
        type={type}
        defaultValue={
          defaultValue || ''
        }
        required={required}
        placeholder={placeholder}
        className="mt-1 w-full p-3 rounded-xl bg-slate-50 border border-slate-200 outline-none focus:border-violet-400 focus:ring-2 focus:ring-violet-100 text-sm font-semibold text-slate-700"
      />

    </label>
  );
}

function Select({
  label,
  name,
  defaultValue,
  children
}) {
  return (
    <label className="block">

      <span className="text-[9px] font-black uppercase tracking-widest text-slate-400 ml-1">
        {label}
      </span>

      <select
        name={name}
        defaultValue={
          defaultValue || ''
        }
        className="mt-1 w-full p-3 rounded-xl bg-slate-50 border border-slate-200 outline-none focus:border-violet-400 text-sm font-semibold text-slate-700"
      >
        {children}
      </select>

    </label>
  );
}

export default MatriculaView;
