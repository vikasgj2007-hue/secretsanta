/* ==========================================================================
   AUTHENTICATION SERVICE
   Connects to Node.js + Express backend session endpoints with PostgreSQL
   ========================================================================== */

class AuthService {
  constructor() {
    this.authListeners = new Set();
    this.currentUser = null;
    this.initSession();
  }

  async initSession() {
    try {
      const res = await fetch('/api/auth/me', {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
      });
      if (res.ok) {
        const data = await res.json();
        if (data.authenticated && data.user) {
          const officialSpcId = data.user.spc_id || data.user.participant_id;
          this.currentUser = {
            id: data.user.id,
            participantId: officialSpcId,
            spcId: officialSpcId,
            participantNumber: officialSpcId,
            name: data.user.full_name,
            email: data.user.email,
            department: data.user.department,
            giftPreference: data.user.gift_preference,
            role: 'faculty',
          };
          this.notifyAuthListeners();
        }
      }
    } catch (e) {
      console.warn('Session check skipped:', e.message);
    }
  }

  getCurrentUser() {
    return this.currentUser;
  }

  subscribeAuth(callback) {
    this.authListeners.add(callback);
    callback(this.currentUser);
    return () => this.authListeners.delete(callback);
  }

  notifyAuthListeners() {
    this.authListeners.forEach((cb) => {
      try { cb(this.currentUser); } catch (e) { console.error(e); }
    });
  }

  /**
   * Faculty Login using Name or Email Address & Official SPC ID (Password)
   */
  async login(identifier, password) {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ identifier, password }),
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Invalid Name/Email or official SPC ID password.');
    }

    const officialSpcId = data.user.spcId || data.user.participantId;
    this.currentUser = {
      id: data.user.id,
      participantId: officialSpcId,
      spcId: officialSpcId,
      participantNumber: officialSpcId,
      name: data.user.fullName,
      email: data.user.email,
      department: data.user.department,
      giftPreference: data.user.giftPreference,
      role: 'faculty',
    };

    this.notifyAuthListeners();
    return this.currentUser;
  }

  /**
   * Admin Login
   */
  async adminLogin(username, password) {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ username, password }),
    });

    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Invalid Administrator credentials.');
    }

    this.currentUser = {
      id: data.admin.id,
      name: data.admin.username,
      username: data.admin.username,
      role: 'admin',
    };

    this.notifyAuthListeners();
    return this.currentUser;
  }

  /**
   * Logout
   */
  async logout() {
    try {
      const endpoint = (this.currentUser && this.currentUser.role === 'admin')
        ? '/api/admin/logout'
        : '/api/auth/logout';
      await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
      });
    } catch (e) {
      console.warn('Logout request warning:', e);
    }

    this.currentUser = null;
    this.notifyAuthListeners();
  }
}

export const authService = new AuthService();
