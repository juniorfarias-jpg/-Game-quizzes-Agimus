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

export async function authenticateStaffLogin(params: {
  username: string;
  password: string;
  staffUsers: StaffUser[];
  masterPassword: string;
  adminDisplayName?: string;
}): Promise<{ session: AuthenticatedStaffSession; matchedStaffUser?: StaffUser } | { error: string }> {
  const normalizedUser = normalizeStaffUsername(params.username);
  const cleanPassword = params.password.trim();

  if (!cleanPassword) {
    return { error: 'Por favor digite a senha de acesso.' };
  }

  // If username/email is entered, authenticate against staff accounts first
  if (normalizedUser) {
    const matched = params.staffUsers.find(
      (u) => normalizeStaffUsername(u.username) === normalizedUser
    );

    if (!matched) {
      // Allow master login if user explicitly typed "admin"
      if (normalizedUser === 'admin' && cleanPassword === (params.masterPassword || 'admin123')) {
        return {
          session: {
            userId: 'master_admin',
            name: params.adminDisplayName?.trim() || 'Administrador Mestre',
            username: 'admin',
            role: 'admin',
            isMaster: true,
          },
        };
      }
      return { error: 'Usuário / e-mail não encontrado.' };
    }

    if (!matched.active) {
      return { error: 'Esta conta está desativada. Contate um administrador.' };
    }

    const valid = await verifyStaffPassword(cleanPassword, matched.passwordHash);
    if (!valid) {
      return { error: 'Senha incorreta para este usuário. Tente novamente.' };
    }

    return {
      session: {
        userId: matched.id,
        name: matched.name,
        username: matched.username,
        role: matched.role,
        isMaster: false,
      },
      matchedStaffUser: matched,
    };
  }

  // No username entered -> verify Master Administrator password
  const targetMaster = params.masterPassword || 'admin123';
  if (cleanPassword === targetMaster) {
    return {
      session: {
        userId: 'master_admin',
        name: params.adminDisplayName?.trim() || 'Administrador Mestre',
        username: 'admin',
        role: 'admin',
        isMaster: true,
      },
    };
  }

  if (params.staffUsers.length > 0) {
    return {
      error: 'Senha mestra incorreta. Para entrar como Colaborador Padrão ou usuário cadastrado, informe também o Usuário / E-mail.',
    };
  }

  return { error: 'Senha incorreta. Tente novamente.' };
}
