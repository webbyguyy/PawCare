import { supabase, supabaseConfigured } from '../config/supabase.js';

const modal = document.querySelector('#auth-modal');
const form = document.querySelector('#auth-form');
const message = document.querySelector('#auth-message');
const nameField = document.querySelector('#name-field');
const passwordField = document.querySelector('#password-field');
const passwordInput = document.querySelector('#auth-password');
const submitButton = document.querySelector('#auth-submit');
const switchButton = document.querySelector('#auth-switch');
const recoveryButton = document.querySelector('#auth-recovery');

let mode = 'login';
let authStateVersion = 0;

function setMessage(text, kind = 'info') {
  message.textContent = text;
  message.dataset.kind = kind;
  message.hidden = !text;
}

function setMode(nextMode) {
  mode = nextMode;
  const isSignup = mode === 'signup';
  const isRecovery = mode === 'recovery';
  const isUpdate = mode === 'update';
  document.querySelector('#auth-title').textContent = isSignup ? 'Create your PawCare account' : isRecovery ? 'Reset your password' : isUpdate ? 'Choose a new password' : 'Sign in to PawCare';
  document.querySelector('#auth-intro').textContent = isSignup ? 'Your account will start with the standard user role.' : isRecovery ? 'We’ll email you a secure password reset link.' : isUpdate ? 'Choose a new password for your account.' : 'Use your account to manage your PawCare services.';
  nameField.hidden = !isSignup;
  document.querySelector('#auth-name').required = isSignup;
  passwordField.hidden = isRecovery;
  passwordInput.required = !isRecovery;
  passwordInput.minLength = isSignup || isUpdate ? 8 : 0;
  passwordInput.autocomplete = isUpdate ? 'new-password' : 'current-password';
  switchButton.hidden = isRecovery || isUpdate;
  recoveryButton.hidden = isSignup || isRecovery || isUpdate;
  switchButton.textContent = isSignup ? 'Already have an account? Sign in' : 'Create an account';
  submitButton.textContent = isSignup ? 'Create Account' : isRecovery ? 'Send Reset Link' : isUpdate ? 'Save New Password' : 'Sign In';
  setMessage('');
}

function open(modeToShow = 'login') {
  setMode(modeToShow);
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  setTimeout(() => (mode === 'signup' ? document.querySelector('#auth-name') : document.querySelector('#auth-email')).focus(), 0);
}

function close() {
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
  form.reset();
}

function updateUserUI(user, profile) {
  const name = profile?.display_name || user?.user_metadata?.display_name || user?.email?.split('@')[0] || 'Pet Parent';
  document.body.classList.toggle('signed-out', !user);
  document.querySelector('#profile-name').textContent = name;
  document.querySelector('#dashboard-name').textContent = name;
  document.querySelector('#role-badge').textContent = profile?.role || 'user';
  if (!user && ['pets', 'profile-page'].includes(document.querySelector('.page.active')?.id)) {
    window.pawcareNavigate?.('home');
  }
}

function useAuthenticatedUser(user) {
  authStateVersion += 1;
  window.pawcareUser = user;
}

async function loadProfile(user) {
  if (!user) {
    if (window.pawcareUser) return false;
    updateUserUI(null, null);
    return true;
  }
  let phase = 'validating the Supabase Auth session';
  let authUser;
  let result;
  try {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (window.pawcareUser?.id !== user.id) return false;
    if (authError) {
      const status = authError.status || null;
      console.error('[PawCare] Supabase could not validate the Auth session.', {
        code: authError.code || 'unknown',
        status,
        message: authError.message,
      });
      setMessage(status === 401
        ? 'Your sign-in session is no longer valid. Sign out and sign in again.'
        : 'Supabase could not validate your sign-in session. Check your connection and retry.', 'error');
      return false;
    }
    authUser = authData.user;
    if (!authUser) {
      setMessage('Supabase has no active user for this session. Sign in again.', 'error');
      return false;
    }
    if (authUser.id !== user.id) {
      console.error('[PawCare] Auth session identity differs from the user that initiated the profile request.', {
        authUserMatchesRequestedUser: false,
      });
      setMessage('The active Supabase session belongs to a different account. Sign out and sign in again.', 'error');
      return false;
    }

    phase = 'reading the matching profile row';
    result = await supabase.from('profiles').select('id, display_name, role').eq('id', authUser.id).maybeSingle();
  } catch (error) {
    if (window.pawcareUser?.id !== user.id) return false;
    console.error(`[PawCare] Network request failed while ${phase}.`, {
      name: error.name,
      message: error.message,
    });
    setMessage(`Could not reach Supabase while ${phase}. Check your connection and retry.`, 'error');
    return false;
  }
  if (window.pawcareUser?.id !== user.id) return false;
  const { data, error } = result;
  if (error || !data) {
    if (error) {
      const code = error.code || 'unknown';
      const status = error.status || null;
      console.error('[PawCare] Profile query failed.', { code, status, message: error.message });
      if (status === 403 || code === '42501') {
        setMessage('Supabase denied access to your own profile. Check the authenticated SELECT grant and own-profile RLS policy.', 'error');
      } else if (status === 401) {
        setMessage('Your sign-in session could not be authorized to read your profile. Sign out and sign in again.', 'error');
      } else if (status === 404 || code === 'PGRST205' || code === '42P01') {
        setMessage('Supabase could not find the profiles table through the Data API. Check that the public schema is exposed.', 'error');
      } else {
        setMessage(`Supabase returned ${code} while loading your profile. Check the browser console for details.`, 'error');
      }
    } else {
      console.warn('[PawCare] No profile row was visible for the authenticated user ID. This can mean a missing row or an RLS identity mismatch.');
      setMessage('No profile row is visible for this signed-in account. Check that profiles.id matches the Auth user ID and that the own-profile SELECT policy applies.', 'error');
    }
    return false;
  }
  if (data.id !== user.id) {
    console.error('[PawCare] Profile identity check failed.', { profileIdMatchesAuthUserId: false });
    setMessage('The profile returned by Supabase does not match the signed-in account. Profile data was not applied.', 'error');
    return false;
  }
  updateUserUI(user, data);
  return true;
}

async function submit(event) {
  event.preventDefault();
  if (!supabaseConfigured) {
    setMessage('Supabase is not configured. Add the project URL and publishable key to your local .env file, then restart Vite.', 'error');
    return;
  }
  const values = new FormData(form);
  const email = String(values.get('email') || '').trim();
  const password = String(values.get('password') || '');
  if (mode === 'signup' && !String(values.get('name') || '').trim()) {
    setMessage('Enter your name to create an account.', 'error');
    return;
  }
  submitButton.disabled = true;
  setMessage('');
  try {
    if (mode === 'signup') {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { display_name: String(values.get('name') || '').trim() },
          emailRedirectTo: window.location.origin,
        },
      });
      if (error) throw error;
      if (data.session) {
        useAuthenticatedUser(data.user);
        if (await loadProfile(data.user)) close();
      } else {
        setMessage('Account created. Check your email to verify your address before signing in.', 'success');
      }
    } else if (mode === 'login') {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      useAuthenticatedUser(data.user);
      if (await loadProfile(data.user)) close();
    } else if (mode === 'recovery') {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
      if (error) throw error;
      setMessage('If an account exists for that address, a password reset link is on its way.', 'success');
    } else if (mode === 'update') {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setMessage('Your password has been updated.', 'success');
      setTimeout(close, 1200);
    }
  } catch (error) {
    setMessage(error.message || 'Authentication failed. Please try again.', 'error');
  } finally {
    submitButton.disabled = false;
  }
}

export function initAuth() {
  window.pawcareAuth = {
    get user() { return supabase?.auth ? window.pawcareUser || null : null; },
    open,
    signOut: async () => {
      if (!supabase) return open();
      const { error } = await supabase.auth.signOut();
      if (error) {
        open();
        setMessage(error.message, 'error');
      }
    },
    close,
  };

  document.querySelector('#signin').addEventListener('click', () => open());
  document.querySelector('#auth-close').addEventListener('click', close);
  modal.addEventListener('click', event => { if (event.target === modal) close(); });
  form.addEventListener('submit', submit);
  switchButton.addEventListener('click', () => setMode(mode === 'signup' ? 'login' : 'signup'));
  recoveryButton.addEventListener('click', () => setMode('recovery'));

  if (!supabaseConfigured) {
    document.body.classList.add('signed-out');
    return;
  }

  supabase.auth.onAuthStateChange((event, session) => {
    const stateVersion = ++authStateVersion;
    window.pawcareUser = session?.user || null;
    setTimeout(() => {
      if (stateVersion !== authStateVersion) return;
      if (event === 'PASSWORD_RECOVERY') open('update');
      void loadProfile(session?.user || null);
    }, 0);
  });
  void supabase.auth.getSession().then(({ data, error }) => {
    if (authStateVersion !== 0) return;
    const stateVersion = ++authStateVersion;
    if (error) setMessage(error.message, 'error');
    window.pawcareUser = data.session?.user || null;
    if (stateVersion === authStateVersion) void loadProfile(data.session?.user || null);
  });
}
