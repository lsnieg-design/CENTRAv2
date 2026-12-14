export const DEFAULT_APP_CONFIG = {
  // =========================================================
  // IDENTIDAD INSTITUCIONAL
  // =========================================================

  institutionName: 'Mi Institución',
  institutionShortName: 'Mi Institución',
  portalTitle: 'Portal Institucional',
  appName: 'Gestión Institucional',

  institutionType: 'Otro',
  institutionMode: 'school',
  institutionDescription: '',

  logoUrl: '/icon-192.png',

  // =========================================================
  // IDENTIDAD VISUAL
  // =========================================================

  primaryColor: '#6d28d9',
  secondaryColor: '#f97316',
  backgroundColor: '#f8fafc',
  textColor: '#1e293b',
  palette: 'violet-orange',

  // =========================================================
  // PERMISOS
  // =========================================================

  rolePermissions: {},

  // =========================================================
  // DOCUMENTOS
  // =========================================================

  document: {
    header: '',
    footer: '',
    signatureName: '',
    signatureRole: '',
    signatures: [
      { id: 'institutional-signature-1', name: '', role: '', imageUrl: '' },
      { id: 'institutional-signature-2', name: '', role: '', imageUrl: '' },
      { id: 'institutional-signature-3', name: '', role: '', imageUrl: '' }
    ],
    showLogo: true,

    studentFileActions: {
      edit: true,
      bitacora: true,
      print: true,
      toggleActive: true
    },

    bitacoraActions: {
      add: true,
      print: true
    }
  },

  // =========================================================
  // NOMBRES / NOMENCLATURAS
  // =========================================================

  labels: {
    person: 'Estudiante',
    people: 'Estudiantes',

    staff: 'Personal',

    group: 'Grupo',
    groups: 'Grupos',

    file: 'Legajo',
    files: 'Legajos',

    level: 'Nivel',
    levels: 'Niveles',

    section: 'Sección',
    sections: 'Secciones',

    area: 'Área',
    areas: 'Áreas',

    team: 'Equipo',
    teams: 'Equipos',

    site: 'Sede',
    sites: 'Sedes'
  },

  // =========================================================
  // DATOS INSTITUCIONALES
  // =========================================================

  address: '',
  phone: '',
  email: '',
  website: '',
  city: '',
  province: '',
  country: 'Argentina',

  schoolYear: new Date().getFullYear(),

  locale: 'es-AR',
  timezone: 'America/Argentina/Buenos_Aires',

  // =========================================================
  // LISTAS CONFIGURABLES
  // =========================================================

  turns: [
    'Mañana',
    'Tarde',
    'Alternado',
    'Vespertino',
    'Doble'
  ],

  scheduleTypes: [
    'Jornada simple',
    'Jornada completa',
    'Doble jornada'
  ],

  modalities: [
    'Sede',
    'Inclusión'
  ],

  eventTypes: [
    'GENERAL',
    'ADMINISTRATIVO',
    'INFORMES',
    'EVENTOS',
    'ACTOS',
    'EFEMÉRIDES',
    'CUMPLEAÑOS'
  ],

  eventTypeSettings: {
    GENERAL: {
      name: 'General',
      color: '#64748b'
    },
    ADMINISTRATIVO: {
      name: 'Administrativo',
      color: '#f59e0b'
    },
    INFORMES: {
      name: 'Informes',
      color: '#3b82f6'
    },
    EVENTOS: {
      name: 'Eventos',
      color: '#8b5cf6'
    },
    ACTOS: {
      name: 'Actos',
      color: '#f97316'
    },
    EFEMÉRIDES: {
      name: 'Efemérides',
      color: '#06b6d4'
    },
    CUMPLEAÑOS: {
      name: 'Cumpleaños',
      color: '#ec4899'
    }
  },

  // =========================================================
  // ROLES DE LA INSTITUCIÓN
  // =========================================================

  roles: [
    'Docente',
    'Equipo Directivo',
    'Equipo Técnico',
    'Auxiliar/Preceptor',
    'Profes Especiales',
    'Administración'
  ],

  holidays: [],

  // =========================================================
  // ESTRUCTURA INSTITUCIONAL
  // =========================================================

  sites: [],
  levels: [],
  sections: [],
  areas: [],
  teams: [],

  // =========================================================
  // CONFIGURACIÓN DEL PERSONAL
  // =========================================================

  staffSettings: {
    showSchoolFields: true,
    showModality: true,
    showSchoolCargoFields: true,
    showWorkDays: false,
    showWeeklyHours: false,
    scheduleEnabled: false,
    showStartDate: true,
    calculateSeniority: true
  },

  staffWeekdays: [
    'Lunes',
    'Martes',
    'Miércoles',
    'Jueves',
    'Viernes',
    'Sábado',
    'Domingo'
  ],

  // =========================================================
  // MÓDULOS / FUNCIONALIDADES
  // =========================================================

  features: {
    calendar: true,
    tasks: true,
    studentFiles: true,
    resources: true,
    externalReports: true,
    notifications: true
  },

  activeModules: {},

  // =========================================================
  // PLAN / PAQUETE
  // =========================================================

  plan: {
    name: 'Personalizado',
    key: 'custom'
  },

  // =========================================================
  // INSTALACIÓN
  // =========================================================

  installation: {
    complete: false
  },

  // =========================================================
  // CONFIGURACIÓN DE ASISTENCIA
  // =========================================================

  attendanceSettings: {
    // group: por grupo/taller; daily: presentismo institucional; both: ambas modalidades.
    mode: 'group',
    allowObservations: true,
    allowGeneralObservations: true,
    allowArrivalTime: true,
    allowJustifiedAbsence: true,
    statuses: [
      { id: 'present', label: 'Presente', shortLabel: 'P' },
      { id: 'absent', label: 'Ausente', shortLabel: 'A' },
      { id: 'late', label: 'Tarde', shortLabel: 'T' },
      { id: 'justified', label: 'Ausencia justificada', shortLabel: 'J' }
    ]
  },

  // =========================================================
  // CONFIGURACIÓN DE TAREAS
  // =========================================================

  taskSettings: {
    enabled: true,

    statuses: [
      { id: 'pending', label: 'Pendiente' },
      { id: 'in_progress', label: 'En proceso' },
      { id: 'completed', label: 'Completada' }
    ],

    priorities: [
      { id: 'low', label: 'Baja' },
      { id: 'medium', label: 'Media' },
      { id: 'high', label: 'Alta' }
    ],

    types: [
      'Administrativa',
      'Pedagógica',
      'Seguimiento',
      'Institucional'
    ],

    assignmentTypes: [
      'user',
      'role',
      'team'
    ],

    createAllowedRoles: [
      'Equipo Directivo',
      'Equipo Técnico',
      'Administración'
    ],

    allowUserAssignment: true,
    allowRoleAssignment: true,
    allowTeamAssignment: true,
    allowComments: true,
    requireDueDate: false,
    allowScheduling: true,
    allowEditing: true,
    allowDeleting: true
  }
};

// =============================================================
// PALETAS
// =============================================================

export const PALETTES = {
  'violet-orange': {
    name: 'Violeta + naranja',
    primary: '#6d28d9',
    secondary: '#f97316',
    background: '#f8fafc',
    text: '#1e293b'
  },
  'blue-teal': {
    name: 'Azul + turquesa',
    primary: '#2563eb',
    secondary: '#0f766e',
    background: '#f8fafc',
    text: '#172033'
  },
  'rose-amber': {
    name: 'Rosa + ámbar',
    primary: '#e11d48',
    secondary: '#d97706',
    background: '#fffaf7',
    text: '#292524'
  },
  'navy-sky': {
    name: 'Azul noche + cielo',
    primary: '#0f3d66',
    secondary: '#0284c7',
    background: '#f5f9fc',
    text: '#172033'
  },
  'green-blue': {
    name: 'Verde + azul',
    primary: '#15803d',
    secondary: '#0f766e',
    background: '#f6fbf7',
    text: '#1b2a22'
  },
  neutral: {
    name: 'Neutros',
    primary: '#475569',
    secondary: '#64748b',
    background: '#f8fafc',
    text: '#1e293b'
  }
};

// =============================================================
// TIPOS DE INSTITUCIÓN
// =============================================================

export const INSTITUTION_TYPES = [
  'Escuela especial',
  'Escuela común',
  'Centro de día',
  'Centro terapéutico',
  'Instituto',
  'ONG',
  'Organización social',
  'Otro'
];

// ============================================================
// MODO DE FUNCIONAMIENTO DE CENTRA
// ============================================================

export const INSTITUTION_MODES = {
  SCHOOL: 'school',
  DAY_CENTER: 'day_center',
  CLINIC: 'clinic'
};

// ============================================================
// CONFIGURACIÓN DEL PERSONAL SEGÚN EL MODO INSTITUCIONAL
// ============================================================

export const STAFF_MODE_DEFAULTS = {
  [INSTITUTION_MODES.SCHOOL]: {
    showSchoolFields: true,
    showModality: true,
    showSchoolCargoFields: true,
    showWorkDays: false,
    showWeeklyHours: false,
    showStartDate: true,
    calculateSeniority: true
  },
  [INSTITUTION_MODES.DAY_CENTER]: {
    showSchoolFields: false,
    showModality: false,
    showSchoolCargoFields: false,
    showWorkDays: true,
    showWeeklyHours: true,
    showStartDate: true,
    calculateSeniority: true
  },
  [INSTITUTION_MODES.CLINIC]: {
    showSchoolFields: false,
    showModality: false,
    showSchoolCargoFields: false,
    showWorkDays: true,
    showWeeklyHours: true,
    showStartDate: true,
    calculateSeniority: true
  }
};

// ============================================================
// DÍAS DE LA SEMANA PARA PERSONAL
// ============================================================

export const STAFF_WEEKDAYS = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo'
];

// ============================================================
// OBTENER CONFIGURACIÓN DEL PERSONAL SEGÚN EL MODO
// ============================================================

export function getStaffModeConfig(config = {}) {
  const mode = config?.institutionMode || INSTITUTION_MODES.SCHOOL;
  return {
    ...STAFF_MODE_DEFAULTS[INSTITUTION_MODES.SCHOOL],
    ...(STAFF_MODE_DEFAULTS[mode] || STAFF_MODE_DEFAULTS[INSTITUTION_MODES.SCHOOL])
  };
}

// ============================================================
// TEXTOS SEGÚN EL TIPO DE INSTITUCIÓN
// ============================================================

export const INSTITUTION_MODE_LABELS = {
  [INSTITUTION_MODES.SCHOOL]: {
    person: 'Estudiante',
    people: 'Estudiantes',
    group: 'Grupo',
    groups: 'Grupos',
    schooling: 'Escolaridad',
    level: 'Nivel',
    levels: 'Niveles',
    shift: 'Turno',
    shifts: 'Turnos'
  },
  [INSTITUTION_MODES.DAY_CENTER]: {
    person: 'Concurrente',
    people: 'Concurrentes',
    group: 'Taller',
    groups: 'Talleres',
    schooling: null,
    level: null,
    levels: null,
    shift: 'Tipo de jornada',
    shifts: 'Tipos de jornada'
  },
  [INSTITUTION_MODES.CLINIC]: {
    person: 'Paciente',
    people: 'Pacientes',
    group: 'Espacio',
    groups: 'Espacios',
    schooling: null,
    level: null,
    levels: null,
    shift: null,
    shifts: null
  }
};

// =============================================================
// PLANES
// =============================================================

export const PLAN_OPTIONS = [
  {
    key: 'basic',
    name: 'Básico',
    description: 'Conjunto inicial de módulos esenciales.'
  },
  {
    key: 'standard',
    name: 'Intermedio',
    description: 'Incluye gestión, seguimiento y reportes.'
  },
  {
    key: 'complete',
    name: 'Completo',
    description: 'Acceso a todos los módulos disponibles.'
  },
  {
    key: 'custom',
    name: 'Personalizado',
    description: 'Módulos elegidos de forma específica para la institución.'
  }
];

// =============================================================
// MÓDULOS ACTIVOS EN CENTRA
// =============================================================

export const MODULES = [
  ['dashboard', 'Inicio'],
  ['tasks', 'Tareas'],
  ['calendar', 'Agenda'],
  ['groups', 'Organización'],
  ['attendance', 'Asistencia'],
  ['matricula', 'Legajos'],
  ['studentFileActions', 'Acciones del legajo'],
  ['resources', 'Recursos'],
  ['informes_externos', 'Informes externos'],
  ['admin', 'Administración'],
  ['personal', 'Personal'],
  ['notifications', 'Notificaciones'],
  ['users', 'Gestión de usuarios'],
  ['configuracion', 'Configuración']
];

// =============================================================
// CATÁLOGO DE MÓDULOS
// =============================================================

export const MODULE_CATALOG = {
  dashboard: {
    description: 'Inicio y resumen general',
    required: true,
    category: 'Núcleo'
  },
  tasks: {
    description: 'Tareas y pendientes',
    category: 'Gestión'
  },
  calendar: {
    description: 'Agenda, eventos y calendario',
    category: 'Gestión'
  },
  groups: {
    description: 'Aulas, grupos, talleres y estudiantes',
    category: 'Personas'
  },
  attendance: {
    description: 'Registro diario de asistencia, tardanzas, observaciones e informes mensuales',
    category: 'Personas'
  },
  matricula: {
    description: 'Legajos y matrícula',
    category: 'Personas'
  },
  studentFileActions: {
    description: 'Acciones disponibles dentro del legajo del estudiante',
    category: 'Personas'
  },
  resources: {
    description: 'Recursos institucionales y generador de notas',
    category: 'Gestión'
  },
  informes_externos: {
    description: 'Informes para terceros',
    category: 'Documentos'
  },
  admin: {
    description: 'Certificados y constancias administrativas',
    category: 'Administración'
  },
  personal: {
    description: 'Gestión del personal',
    category: 'Administración'
  },
  notifications: {
    description: 'Avisos y notificaciones',
    category: 'Comunicación'
  },
  users: {
    description: 'Usuarios y permisos',
    category: 'Administración'
  },
  configuracion: {
    description: 'Configuración de la institución',
    required: true,
    category: 'Núcleo'
  }
};

// =============================================================
// COMPATIBILIDAD CON FEATURES ANTIGUAS
// =============================================================

const LEGACY_FEATURE_MAP = {
  calendar: 'calendar',
  tasks: 'tasks',
  studentFiles: 'matricula',
  resources: 'resources',
  externalReports: 'informes_externos',
  notifications: 'notifications'
};

// =============================================================
// COMPROBAR SI UN MÓDULO ESTÁ ACTIVO
// =============================================================

export function isModuleEnabled(config, moduleId) {
  if (MODULE_CATALOG[moduleId]?.required) {
    return true;
  }

  if (
    config?.activeModules &&
    Object.prototype.hasOwnProperty.call(config.activeModules, moduleId)
  ) {
    return config.activeModules[moduleId] !== false;
  }

  const legacyKey = Object.entries(LEGACY_FEATURE_MAP).find(
    ([, id]) => id === moduleId
  )?.[0];

  if (
    legacyKey &&
    config?.features &&
    config.features[legacyKey] === false
  ) {
    return false;
  }

  return true;
}

// =============================================================
// ETIQUETAS DE FEATURES ANTIGUAS
// =============================================================

export const FEATURE_LABELS = {
  calendar: 'Agenda',
  tasks: 'Tareas',
  studentFiles: 'Legajos',
  resources: 'Recursos',
  externalReports: 'Informes externos',
  notifications: 'Notificaciones'
};

// =============================================================
// PERMISOS POR ROL
// =============================================================

export function defaultPermissionsForRole(role) {
  const all = Object.fromEntries(MODULES.map(([id]) => [id, false]));

  all.dashboard = true;
  all.tasks = true;
  all.calendar = true;
  all.groups = true;

  if (
    [
      'admin',
      'super-admin',
      'Administración',
      'Equipo Directivo',
      'Dirección Inclusión'
    ].includes(role)
  ) {
    for (const [id] of MODULES) {
      all[id] = true;
    }
  } else if (
    ['Equipo Técnico', 'Equipo Técnico Inclusión'].includes(role)
  ) {
    ['matricula', 'resources', 'informes_externos', 'notifications'].forEach(
      id => {
        all[id] = true;
      }
    );
  } else if (
    ['Docente', 'DAI', 'Inclusión', 'Profes Especiales'].includes(role)
  ) {
    ['matricula', 'resources', 'notifications', 'attendance'].forEach(id => {
      all[id] = true;
    });
  } else if (role === 'Auxiliar/Preceptor') {
    ['matricula', 'resources', 'notifications', 'attendance'].forEach(id => {
      all[id] = true;
    });
  }

  return all;
}

// =============================================================
// OBTENER PERMISOS DEL ROL
// =============================================================

export function getRolePermissions(config, role) {
  const defaults = defaultPermissionsForRole(role);
  return {
    ...defaults,
    ...(config?.rolePermissions?.[role] || {})
  };
}

// =============================================================
// COMPROBAR ACCESO A MÓDULO
// =============================================================

export function canAccessModule(config, role, moduleId) {
  if (!isModuleEnabled(config, moduleId)) {
    return false;
  }

  if (role === 'super-admin' || role === 'admin') {
    return true;
  }

  return !!getRolePermissions(config, role)[moduleId];
}

// =============================================================
// NORMALIZAR CONFIGURACIÓN
// =============================================================

export function normalizeAppConfig(value = {}) {
  const merged = {
    ...DEFAULT_APP_CONFIG,
    ...value,

    document: {
      ...DEFAULT_APP_CONFIG.document,
      ...(value.document || {}),

      studentFileActions: {
        ...DEFAULT_APP_CONFIG.document.studentFileActions,
        ...(value.document?.studentFileActions || {})
      },

      bitacoraActions: {
        ...DEFAULT_APP_CONFIG.document.bitacoraActions,
        ...(value.document?.bitacoraActions || {})
      },

      signatures: [0, 1, 2].map(index => {
        const signature = value.document?.signatures?.[index] || {};
        return {
          id: signature.id || `institutional-signature-${index + 1}`,
          name: typeof signature.name === 'string' ? signature.name : '',
          role: typeof signature.role === 'string' ? signature.role : '',
          imageUrl: typeof signature.imageUrl === 'string' ? signature.imageUrl : ''
        };
      })
    },

    labels: {
      ...DEFAULT_APP_CONFIG.labels,
      ...(value.labels || {})
    },

    features: {
      ...DEFAULT_APP_CONFIG.features,
      ...(value.features || {})
    },

    plan: {
      ...DEFAULT_APP_CONFIG.plan,
      ...(value.plan || {})
    },

    installation: {
      ...DEFAULT_APP_CONFIG.installation,
      ...(value.installation || {})
    },

    attendanceSettings: {
      ...DEFAULT_APP_CONFIG.attendanceSettings,
      ...(value.attendanceSettings || {}),
      mode: ['group', 'daily', 'both'].includes(value.attendanceSettings?.mode)
        ? value.attendanceSettings.mode
        : DEFAULT_APP_CONFIG.attendanceSettings.mode,
      statuses: Array.isArray(value.attendanceSettings?.statuses)
        ? value.attendanceSettings.statuses
        : DEFAULT_APP_CONFIG.attendanceSettings.statuses
    },

    taskSettings: {
      ...DEFAULT_APP_CONFIG.taskSettings,
      ...(value.taskSettings || {})
    },

    eventTypeSettings: {
      ...DEFAULT_APP_CONFIG.eventTypeSettings,
      ...(value.eventTypeSettings || {})
    }
  };

  if (!Array.isArray(merged.taskSettings.statuses)) {
    merged.taskSettings.statuses = DEFAULT_APP_CONFIG.taskSettings.statuses;
  }

  if (!Array.isArray(merged.taskSettings.priorities)) {
    merged.taskSettings.priorities = DEFAULT_APP_CONFIG.taskSettings.priorities;
  }

  if (!Array.isArray(merged.taskSettings.types)) {
    merged.taskSettings.types = DEFAULT_APP_CONFIG.taskSettings.types;
  }

  const defaultEventColors = [
    '#64748b',
    '#f59e0b',
    '#3b82f6',
    '#8b5cf6',
    '#f97316',
    '#06b6d4',
    '#ec4899',
    '#22c55e',
    '#ef4444',
    '#14b8a6'
  ];

  const normalizedEventTypeSettings = {
    ...DEFAULT_APP_CONFIG.eventTypeSettings,
    ...(merged.eventTypeSettings || {})
  };

  (merged.eventTypes || []).forEach((type, index) => {
    const id = String(type);
    if (!normalizedEventTypeSettings[id]) {
      normalizedEventTypeSettings[id] = {
        name: id
          .toLowerCase()
          .replaceAll('_', ' ')
          .replace(/\b\w/g, char => char.toUpperCase()),
        color: defaultEventColors[index % defaultEventColors.length]
      };
    }
  });

  merged.eventTypeSettings = normalizedEventTypeSettings;

  if (!Array.isArray(merged.taskSettings.assignmentTypes)) {
    merged.taskSettings.assignmentTypes = DEFAULT_APP_CONFIG.taskSettings.assignmentTypes;
  }

  // Asistencia es un módulo opcional: comienza desactivado y puede
  // habilitarse desde Configuración cuando la institución lo solicite.
  const defaultActiveModules = Object.fromEntries(
    MODULES.map(([id]) => [id, id !== 'attendance'])
  );

  const hasExplicitModules =
    value && Object.prototype.hasOwnProperty.call(value, 'activeModules');

  merged.activeModules = {
    ...defaultActiveModules,
    ...(hasExplicitModules ? value.activeModules || {} : {})
  };

  if (!hasExplicitModules && value?.features) {
    Object.entries(LEGACY_FEATURE_MAP).forEach(([legacyKey, moduleId]) => {
      if (value.features[legacyKey] === false) {
        merged.activeModules[moduleId] = false;
      }
    });
  }

  MODULES.forEach(([id]) => {
    if (MODULE_CATALOG[id]?.required) {
      merged.activeModules[id] = true;
    }
  });

  if (!Object.values(INSTITUTION_MODES).includes(merged.institutionMode)) {
    merged.institutionMode =
      DEFAULT_APP_CONFIG.institutionMode || INSTITUTION_MODES.SCHOOL;
  }

  const allRoles = Array.from(
    new Set([
      ...(merged.roles || []),
      ...Object.keys(merged.rolePermissions || {})
    ])
  );

  const permissions = {
    ...merged.rolePermissions
  };

  allRoles.forEach(role => {
    permissions[role] = getRolePermissions(
      {
        ...merged,
        rolePermissions: permissions
      },
      role
    );
  });

  merged.rolePermissions = permissions;

  [
    'turns',
    'scheduleTypes',
    'modalities',
    'eventTypes',
    'roles',
    'holidays',
    'sites',
    'levels',
    'sections',
    'areas',
    'teams',
    'staffWeekdays'
  ].forEach(key => {
    if (!Array.isArray(merged[key])) {
      merged[key] = DEFAULT_APP_CONFIG[key];
    }
  });

  if (!Array.isArray(merged.staffWeekdays) || merged.staffWeekdays.length === 0) {
    merged.staffWeekdays = [...STAFF_WEEKDAYS];
  } else {
    merged.staffWeekdays = merged.staffWeekdays
      .map(value => (typeof value === 'string' ? value.trim() : ''))
      .filter(Boolean);

    if (merged.staffWeekdays.length === 0) {
      merged.staffWeekdays = [...STAFF_WEEKDAYS];
    }
  }

  if (
    !merged.staffSettings ||
    typeof merged.staffSettings !== 'object' ||
    Array.isArray(merged.staffSettings)
  ) {
    merged.staffSettings = {};
  }

  const staffModeDefaults = getStaffModeConfig(merged);
  merged.staffSettings = {
    ...staffModeDefaults,
    ...merged.staffSettings
  };

  return merged;
}

// =============================================================
// TIPOS DE EVENTO
// =============================================================

export function getEventTypeConfig(config, type) {
  const normalized = normalizeAppConfig(config);
  const fallbackName = String(type || 'GENERAL')
    .toLowerCase()
    .replaceAll('_', ' ')
    .replace(/\b\w/g, char => char.toUpperCase());

  return (
    normalized.eventTypeSettings?.[type] || {
      name: fallbackName,
      color: '#64748b'
    }
  );
}

export function getEventTypesConfig(config) {
  const normalized = normalizeAppConfig(config);
  return (normalized.eventTypes || []).map(type => ({
    id: type,
    ...(normalized.eventTypeSettings?.[type] || {
      name: String(type)
        .toLowerCase()
        .replaceAll('_', ' ')
        .replace(/\b\w/g, char => char.toUpperCase()),
      color: '#64748b'
    })
  }));
}

// =============================================================
// COMPATIBILIDAD TEMPORAL SIN STORAGE LOCAL
// =============================================================

export function getCachedAppConfig() {
  return normalizeAppConfig({});
}

export function cacheAppConfig(config) {
  return normalizeAppConfig(config);
}

// =============================================================
// APLICAR IDENTIDAD VISUAL
// =============================================================

export function applyBranding(config) {
  const c = normalizeAppConfig(config);

  if (typeof document === 'undefined') {
    return;
  }

  const root = document.documentElement;
  const palette = PALETTES[c.palette] || null;
  const primary = palette?.primary || c.primaryColor;
  const secondary = palette?.secondary || c.secondaryColor;
  const background = palette?.background || c.backgroundColor;
  const text = palette?.text || c.textColor;

  root.style.setProperty('--app-primary', primary);
  root.style.setProperty('--app-secondary', secondary);
  root.style.setProperty('--app-background', background);
  root.style.setProperty('--app-text', text);
  root.style.setProperty('--app-primary-soft', `${primary}18`);
  root.style.setProperty('--app-secondary-soft', `${secondary}18`);

  let style = document.getElementById('app-dynamic-branding');
  if (!style) {
    style = document.createElement('style');
    style.id = 'app-dynamic-branding';
    document.head.appendChild(style);
  }

  style.textContent = `
    .bg-violet-800 { background-color: var(--app-primary) !important; }
    .bg-violet-700 { background-color: var(--app-primary) !important; }
    .bg-violet-600 { background-color: var(--app-primary) !important; }
    .text-violet-600 { color: var(--app-primary) !important; }
    .text-violet-700 { color: var(--app-primary) !important; }
    .text-violet-900 { color: color-mix(in srgb, var(--app-primary) 72%, #111827) !important; }
    .bg-violet-50 { background-color: var(--app-primary-soft) !important; }
    .border-violet-100 { border-color: color-mix(in srgb, var(--app-primary) 18%, white) !important; }
    .border-violet-600 { border-color: var(--app-primary) !important; }
    .text-orange-500 { color: var(--app-secondary) !important; }
    .text-orange-600 { color: var(--app-secondary) !important; }
    .bg-orange-500 { background-color: var(--app-secondary) !important; }
    .bg-orange-50 { background-color: var(--app-secondary-soft) !important; }
  `;

  document.title = c.portalTitle || c.appName;
}

// =============================================================
// NOMBRE DE LA INSTITUCIÓN
// =============================================================

export function getInstitutionName(config = {}) {
  return (
    normalizeAppConfig(config).institutionName || 'Mi Institución'
  );
}
