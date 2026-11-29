// Inkstone sign-in and progress sync for the phone app and the hosted web version.
// Uses Firebase Authentication (Apple, Google, email + password) and Cloud Firestore.
// The page (index.html) looks for window.InkstoneAuth and listens for the
// "inkstone-auth" event, so this file is all it needs.
//
// Fill in firebase-config.js before building. See README.md.

import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getAuth, onAuthStateChanged, signInWithPopup, signInWithCredential,
  GoogleAuthProvider, OAuthProvider, signOut as fbSignOut,
  createUserWithEmailAndPassword, signInWithEmailAndPassword,
  sendPasswordResetEmail, sendEmailVerification,
  indexedDBLocalPersistence, initializeAuth, browserLocalPersistence
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  getFirestore, doc, getDoc, setDoc, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { firebaseConfig, APPLE_ENABLED } from './firebase-config.js';

const app = initializeApp(firebaseConfig);
const native = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
// Inside the native WebView, popups don't work: use the native plugin, then hand the
// credential to the web SDK so Firestore knows who you are.
const auth = native
  ? initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] })
  : getAuth(app);
const db = getFirestore(app);
const NativeAuth = native ? window.Capacitor.Plugins.FirebaseAuthentication : null;

let current = null;
const toUser = u => u ? { uid: u.uid, name: u.displayName || (u.email ? u.email.split('@')[0] : '') } : null;

async function signIn(kind) {
  if (native) {
    if (!NativeAuth) throw new Error('FirebaseAuthentication plugin missing');
    if (kind === 'google') {
      const r = await NativeAuth.signInWithGoogle();
      const cred = GoogleAuthProvider.credential(r.credential?.idToken, r.credential?.accessToken);
      return toUser((await signInWithCredential(auth, cred)).user);
    }
    if (kind === 'apple') {
      const r = await NativeAuth.signInWithApple({ skipNativeAuth: true });
      const provider = new OAuthProvider('apple.com');
      const cred = provider.credential({ idToken: r.credential?.idToken, rawNonce: r.credential?.nonce });
      return toUser((await signInWithCredential(auth, cred)).user);
    }
  } else {
    const provider = kind === 'apple' ? new OAuthProvider('apple.com') : new GoogleAuthProvider();
    if (kind === 'apple') { provider.addScope('email'); provider.addScope('name'); }
    return toUser((await signInWithPopup(auth, provider)).user);
  }
  return null;
}

// Email and password: works the same in the browser and inside the native app.
async function signInEmail(email, password, create) {
  if (create) {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    try { await sendEmailVerification(cred.user); } catch (e) {}
    return toUser(cred.user);
  }
  return toUser((await signInWithEmailAndPassword(auth, email, password)).user);
}

async function resetPassword(email) {
  try { await sendPasswordResetEmail(auth, email); }
  catch (e) { if (e.code !== 'auth/user-not-found') throw e; } // don't reveal whether an account exists
}

const ref = () => current ? doc(db, 'users', current.uid) : null;

async function pull() {
  const r = ref(); if (!r) return null;
  const snap = await getDoc(r);
  return snap.exists() ? snap.data().s : null;
}

async function push(json) {
  const r = ref(); if (!r) return;
  await setDoc(r, { s: json, updated: serverTimestamp() });
}

async function signOut() {
  if (native && NativeAuth) { try { await NativeAuth.signOut(); } catch (e) {} }
  await fbSignOut(auth);
}

window.InkstoneAuth = { apple: APPLE_ENABLED, signIn, signInEmail, resetPassword, pull, push, signOut, user: () => toUser(current) };
onAuthStateChanged(auth, u => {
  current = u;
  window.dispatchEvent(new Event('inkstone-auth'));
});
window.dispatchEvent(new Event('inkstone-auth'));
