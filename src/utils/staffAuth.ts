import { AuthenticatedStaffSession, StaffUser } from '../types/game';

export function normalizeStaffUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateRandomSaltHex(byteLength = 12): string {
  const arr = new Uint8Array(byteLength);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < byteLength; i++) {
      arr[i] = Math.floor(Math.random() * 256);
    }
  }
  return bytesToHex(arr);
}

async function sha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    const encoded = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return bytesToHex(new Uint8Array(digest));
  }
  // Minimal deterministic fallback for restricted non-secure contexts
  let h1 = 0x811c9dc5;
  let h2 = 0xdeadbeef;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x5bd1e995);
  }
  return `fb_${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export async function hashStaffPassword(password: string): Promise<string> {
  const salt = generateRandomSaltHex(12);
  const digest = await sha256Hex(`${salt}:${password}`);
  return `sha256$${salt}$${digest}`;
}

export async function verifyStaffPassword(password: string, storedHash: string): Promise<boolean> {
  if (!storedHash) return false;
  if (storedHash.startsWith('sha256$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 3) return false;
    const [, salt, expectedHex] = parts;
    const actualHex = await sha256Hex(`${salt}:${password}`);
    return actualHex === expectedHex;
  }
  return password === storedHash;
}

export const DEFAULT_MASTER_USERNAME = 'admin';

export async function authenticateStaffLogin(params: {
  username: string;
  password: string;
  staffUsers: StaffUser[];
  masterPassword: string;
  adminUsername?: string;
  adminDisplayName?: string;
}): Promise<{ session: AuthenticatedStaffSession; matchedStaffUser?: StaffUser } | { error: string }> {
  const normalizedUser = normalizeStaffUsername(params.username);
  const cleanPassword = params.password.trim();

  if (!normalizedUser && !cleanPassword) {
    return { error: 'Por favor informe o nome / usuário e a senha de acesso.' };
  }
  if (!normalizedUser) {
    return { error: 'Por favor informe o nome / usuário ou e-mail.' };
  }
  if (!cleanPassword) {
    return { error: 'Por favor digite a senha de acesso.' };
  }

  // 1. Check registered Staff / Admin / Collaborator accounts first (by username or exact name)
  const matchedByUsername = params.staffUsers.find(
    (u) => normalizeStaffUsername(u.username) === normalizedUser
  );

  if (matchedByUsername) {
    if (!matchedByUsername.active) {
      return { error: 'Esta conta está desativada. Contate um administrador.' };
    }

    const valid = await verifyStaffPassword(cleanPassword, matchedByUsername.passwordHash);
    if (!valid) {
      return { error: 'Senha incorreta para este usuário. Tente novamente.' };
    }

    return {
      session: {
        userId: matchedByUsername.id,
        name: matchedByUsername.name,
        username: matchedByUsername.username,
        role: matchedByUsername.role,
        isMaster: false,
      },
      matchedStaffUser: matchedByUsername,
    };
  }

  const matchedByNameList = params.staffUsers.filter(
    (u) => normalizeStaffUsername(u.name) === normalizedUser
  );

  if (matchedByNameList.length > 0) {
    for (const candidate of matchedByNameList) {
      const valid = await verifyStaffPassword(cleanPassword, candidate.passwordHash);
      if (valid) {
        if (!candidate.active) {
          return { error: 'Esta conta está desativada. Contate um administrador.' };
        }
        return {
          session: {
            userId: candidate.id,
            name: candidate.name,
            username: candidate.username,
            role: candidate.role,
            isMaster: false,
          },
          matchedStaffUser: candidate,
        };
      }
    }
    if (matchedByNameList.every((u) => !u.active)) {
      return { error: 'Esta conta está desativada. Contate um administrador.' };
    }
    return { error: 'Senha incorreta para este usuário. Tente novamente.' };
  }

  // 2. Check Master Administrator (strictly requires matching master username/displayName AND password)
  const configuredMasterUser = normalizeStaffUsername(params.adminUsername || DEFAULT_MASTER_USERNAME) || DEFAULT_MASTER_USERNAME;
  const normalizedDisplayName = params.adminDisplayName ? normalizeStaffUsername(params.adminDisplayName) : '';
  const isMasterIdentifier =
    normalizedUser === configuredMasterUser ||
    (normalizedDisplayName.length > 0 && normalizedUser === normalizedDisplayName);

  if (isMasterIdentifier) {
    const targetMaster = params.masterPassword || 'admin123';
    const masterValid = await verifyStaffPassword(cleanPassword, targetMaster);
    if (!masterValid) {
      return { error: 'Senha incorreta para o Administrador. Tente novamente.' };
    }

    return {
      session: {
        userId: 'master_admin',
        name: params.adminDisplayName?.trim() || 'Administrador Mestre',
        username: params.adminUsername?.trim() || DEFAULT_MASTER_USERNAME,
        role: 'admin',
        isMaster: true,
      },
    };
  }

  return { error: 'Nome / usuário ou senha inválidos. Verifique os dados informados.' };
}
