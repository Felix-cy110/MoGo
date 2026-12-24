export class ApiError extends Error {
  constructor(code, message, status) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

export const CLOUD_SERVER_STORAGE_KEY = 'mogo.cloud-server';

export const settingsMessages = Object.freeze({
  zh: Object.freeze({
    settings: '设置',
    settingsDescription: '调整语言、界面外观、云服务器和本地数据',
    appearance: '界面外观',
    settingsBack: '返回上一页',
    backToSettings: '返回设置',
    cloudServer: '云服务器',
    cloudServerNotConfigured: '未配置',
    cloudServerDialogTitle: '配置云服务器',
    cloudServerIp: 'IP 地址',
    cloudServerIpPlaceholder: '例如 192.168.1.100',
    cloudServerPort: '端口',
    cloudServerPortPlaceholder: '1 - 65535，例如 8080',
    cloudServerSave: '保存',
    cloudServerClear: '清除配置',
    cloudServerSaved: '云服务器配置已保存',
    cloudServerCleared: '云服务器配置已清除',
    cloudServerSaveFailed: '云服务器配置保存失败，请重试',
    cloudServerIpRequired: '请输入云服务器 IP 地址',
    cloudServerIpInvalid: '请输入有效的 IPv4 或 IPv6 地址',
    cloudServerPortRequired: '请输入云服务器端口',
    cloudServerPortInvalid: '端口必须是 1 到 65535 之间的整数',
    dataManagement: '数据管理',
    dataBackupDescription: '导出文件包含 SQLite 和个人资料 JSON。',
    exportData: '导出数据',
    importData: '导入数据',
    exportBackupTitle: '导出加密备份',
    importBackupTitle: '导入加密备份',
    backupPassword: '备份密码',
    backupPasswordConfirm: '确认密码',
    backupPasswordHint: '至少 8 个字符。请妥善保存，密码无法找回。',
    backupFile: '备份文件',
    chooseBackupFile: '选择备份文件',
    conflictPolicy: '冲突处理',
    overwriteExistingData: '覆盖原有数据',
    keepExistingData: '原有数据保持',
    keepExistingDataHint: '保留已经存在的本地文件，只导入缺失的数据文件。',
    confirmExport: '确认导出',
    confirmImport: '确认导入',
    cancel: '取消',
    confirm: '确定',
    backupExported: '数据已加密导出',
    backupImported: '数据已导入',
    backupKeptExisting: '已保留原有数据',
    backupPasswordTooShort: '密码至少需要 8 个字符',
    backupPasswordMismatch: '两次输入的密码不一致',
    backupFileRequired: '请选择 .mogo 备份文件',
    backupFileTooLarge: '备份文件过大，无法导入',
    backupDecryptFailed: '密码错误或备份文件已损坏',
    backupExportFailed: '数据导出失败',
    backupRestoreFailed: '数据导入失败，原有数据未被修改',
    backupInvalid: '无法识别这个备份文件'
  }),
  en: Object.freeze({
    settings: 'Settings',
    settingsDescription: 'Choose the language, appearance, cloud server, and local data options',
    appearance: 'Appearance',
    settingsBack: 'Back',
    backToSettings: 'Back to settings',
    cloudServer: 'Cloud server',
    cloudServerNotConfigured: 'Not configured',
    cloudServerDialogTitle: 'Configure cloud server',
    cloudServerIp: 'IP address',
    cloudServerIpPlaceholder: 'e.g. 192.168.1.100',
    cloudServerPort: 'Port',
    cloudServerPortPlaceholder: '1 - 65535, e.g. 8080',
    cloudServerSave: 'Save',
    cloudServerClear: 'Clear',
    cloudServerSaved: 'Cloud server saved',
    cloudServerCleared: 'Cloud server cleared',
    cloudServerSaveFailed: 'Could not save cloud server settings. Please retry.',
    cloudServerIpRequired: 'Enter the cloud server IP address',
    cloudServerIpInvalid: 'Enter a valid IPv4 or IPv6 address',
    cloudServerPortRequired: 'Enter the cloud server port',
    cloudServerPortInvalid: 'Port must be an integer between 1 and 65535',
    dataManagement: 'Data management',
    dataBackupDescription: 'The export contains SQLite and profile JSON data.',
    exportData: 'Export data',
    importData: 'Import data',
    exportBackupTitle: 'Export encrypted backup',
    importBackupTitle: 'Import encrypted backup',
    backupPassword: 'Backup password',
    backupPasswordConfirm: 'Confirm password',
    backupPasswordHint: 'Use at least 8 characters. The password cannot be recovered.',
    backupFile: 'Backup file',
    chooseBackupFile: 'Choose backup file',
    conflictPolicy: 'Conflict handling',
    overwriteExistingData: 'Overwrite existing data',
    keepExistingData: 'Keep existing data',
    keepExistingDataHint: 'Keep local files that already exist and import only missing data files.',
    confirmExport: 'Export',
    confirmImport: 'Import',
    cancel: 'Cancel',
    confirm: 'OK',
    backupExported: 'Encrypted data exported',
    backupImported: 'Data imported',
    backupKeptExisting: 'Existing data kept',
    backupPasswordTooShort: 'Password must contain at least 8 characters',
    backupPasswordMismatch: 'Passwords do not match',
    backupFileRequired: 'Choose a .mogo backup file',
    backupFileTooLarge: 'The backup file is too large to import',
    backupDecryptFailed: 'The password is incorrect or the backup is damaged',
    backupExportFailed: 'Could not export data',
    backupRestoreFailed: 'Could not import data. Existing data was not changed',
    backupInvalid: 'This backup file is not supported'
  })
});

export const BACKUP_CONFLICT_POLICY = Object.freeze({
  OVERWRITE: 'OVERWRITE',
  KEEP_EXISTING: 'KEEP_EXISTING',
});

export const createJsonRequest = ({ baseUrl = '', fetchImpl = globalThis.fetch } = {}) => {
  if (!fetchImpl) throw new Error('fetchImpl is required');
  return async (path, options = {}) => {
    const url = `${baseUrl.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;
    const response = await fetchImpl(url, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) }
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new ApiError(body.code || 'REQUEST_FAILED', body.message || 'Request failed', response.status);
    }
    return response.json();
  };
};

export const createBackupApi = (options = {}) => {
  const request = createJsonRequest(options);
  return Object.freeze({
    exportData: password => request('backup/export', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),
    importData: ({ content, password, conflictPolicy }) => request('backup/import', {
      method: 'POST',
      body: JSON.stringify({ content, password, conflictPolicy }),
    }),
  });
};

export const backupErrorKey = (error, fallback = 'backupRestoreFailed') => ({
  BACKUP_PASSWORD_INVALID: 'backupPasswordTooShort',
  BACKUP_DECRYPT_FAILED: 'backupDecryptFailed',
  BACKUP_EXPORT_FAILED: 'backupExportFailed',
  BACKUP_RESTORE_FAILED: 'backupRestoreFailed',
  BACKUP_INVALID: 'backupInvalid',
}[error?.code] || fallback);

export const createClientRequestId = () => {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
};

export const COLOR_THEME = Object.freeze({
  LIGHT: 'light',
  DARK: 'dark'
});

const isManualColorTheme = theme => theme === COLOR_THEME.LIGHT || theme === COLOR_THEME.DARK;

export const getScheduledColorTheme = (now = new Date()) => {
  const hour = now.getHours();
  return hour >= 18 || hour < 8 ? COLOR_THEME.DARK : COLOR_THEME.LIGHT;
};

export const getNextColorThemeBoundary = (now = new Date()) => {
  const boundary = new Date(now.getTime());
  const hour = now.getHours();

  if (hour < 8) {
    boundary.setHours(8, 0, 0, 0);
  } else if (hour < 18) {
    boundary.setHours(18, 0, 0, 0);
  } else {
    boundary.setDate(boundary.getDate() + 1);
    boundary.setHours(8, 0, 0, 0);
  }

  return boundary;
};

export const isColorThemeOverrideActive = (overrideUntil, now = new Date()) => {
  const timestamp = Number(overrideUntil);
  return Number.isFinite(timestamp) && timestamp > now.getTime();
};

export const resolveColorThemePreference = ({
  storedTheme,
  storedOverrideUntil,
  now = new Date()
} = {}) => {
  if (!isManualColorTheme(storedTheme)) {
    return {
      theme: getScheduledColorTheme(now),
      overrideUntil: null,
      shouldPersistOverride: false,
      shouldClearOverride: storedTheme != null || storedOverrideUntil != null
    };
  }

  if (storedOverrideUntil == null) {
    return {
      theme: storedTheme,
      overrideUntil: getNextColorThemeBoundary(now).getTime(),
      shouldPersistOverride: true,
      shouldClearOverride: false
    };
  }

  if (isColorThemeOverrideActive(storedOverrideUntil, now)) {
    return {
      theme: storedTheme,
      overrideUntil: Number(storedOverrideUntil),
      shouldPersistOverride: false,
      shouldClearOverride: false
    };
  }

  return {
    theme: getScheduledColorTheme(now),
    overrideUntil: null,
    shouldPersistOverride: false,
    shouldClearOverride: true
  };
};

const isValidIpv4 = value => {
  const parts = value.split('.');
  if (parts.length !== 4) return false;
  return parts.every(part => /^(?:0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255);
};

const isValidIpv6Group = group => /^[0-9a-fA-F]{1,4}$/.test(group);

const isValidIpv6 = value => {
  if (!value || !value.includes(':') || value.includes(':::')) return false;
  const halves = value.split('::');
  if (halves.length > 2) return false;

  const parseSide = (side, allowIpv4Tail) => {
    if (!side) return { count: 0, valid: true };
    const segments = side.split(':');
    if (allowIpv4Tail && segments[segments.length - 1].includes('.')) {
      const tail = segments.pop();
      if (!isValidIpv4(tail)) return { count: 0, valid: false };
      if (!segments.every(isValidIpv6Group)) return { count: 0, valid: false };
      return { count: segments.length + 2, valid: true };
    }
    if (!segments.every(isValidIpv6Group)) return { count: 0, valid: false };
    return { count: segments.length, valid: true };
  };

  if (halves.length === 1) {
    const parsed = parseSide(halves[0], true);
    return parsed.valid && parsed.count === 8;
  }

  const left = parseSide(halves[0], false);
  const right = parseSide(halves[1], true);
  return left.valid && right.valid && left.count + right.count < 8;
};

const normalizeCloudServerIp = value => {
  if (typeof value !== 'string') return { ip: '', bracketed: false };
  const trimmed = value.trim();
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    return { ip: trimmed.slice(1, -1), bracketed: true };
  }
  return { ip: trimmed, bracketed: false };
};

export const isValidCloudServerIp = value => {
  const { ip, bracketed } = normalizeCloudServerIp(value);
  if (!ip) return false;
  if (bracketed) return isValidIpv6(ip);
  return isValidIpv4(ip) || isValidIpv6(ip);
};

export const parseCloudServerPort = value => {
  if (value == null) return null;
  const trimmed = String(value).trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const port = Number(trimmed);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  return port;
};

export const validateCloudServerDraft = ({ ip = '', port = '' } = {}) => {
  const { ip: normalizedIp, bracketed } = normalizeCloudServerIp(ip);
  const trimmedPort = String(port ?? '').trim();

  if (!normalizedIp && !trimmedPort) {
    return { valid: true, cleared: true, value: null, errorKey: null };
  }
  if (!normalizedIp) {
    return { valid: false, cleared: false, value: null, errorKey: 'cloudServerIpRequired' };
  }
  const ipValid = bracketed ? isValidIpv6(normalizedIp) : isValidCloudServerIp(normalizedIp);
  if (!ipValid) {
    return { valid: false, cleared: false, value: null, errorKey: 'cloudServerIpInvalid' };
  }
  if (!trimmedPort) {
    return { valid: false, cleared: false, value: null, errorKey: 'cloudServerPortRequired' };
  }
  const parsedPort = parseCloudServerPort(trimmedPort);
  if (parsedPort == null) {
    return { valid: false, cleared: false, value: null, errorKey: 'cloudServerPortInvalid' };
  }
  return {
    valid: true,
    cleared: false,
    value: { ip: normalizedIp, port: parsedPort },
    errorKey: null,
  };
};

export const parseStoredCloudServer = raw => {
  if (raw == null || raw === '') return null;
  let candidate = raw;
  if (typeof raw === 'string') {
    try {
      candidate = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!candidate || typeof candidate !== 'object') return null;
  if (candidate.ip == null || candidate.port == null) return null;
  const result = validateCloudServerDraft({
    ip: String(candidate.ip),
    port: String(candidate.port),
  });
  return result.valid && !result.cleared ? result.value : null;
};

export const formatCloudServerEndpoint = config => {
  if (!config?.ip || !config?.port) return '';
  return config.ip.includes(':') ? `[${config.ip}]:${config.port}` : `${config.ip}:${config.port}`;
};
