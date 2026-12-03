"use client";

import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";

const firebaseConfig = {
  apiKey:
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY ||
    "AIzaSyDG4sUO3MAQ212zZry_IAENVDeRmJig02o",
  authDomain:
    process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ||
    "student-commute-09.firebaseapp.com",
  projectId:
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "student-commute-09",
  storageBucket:
    process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ||
    "student-commute-09.firebasestorage.app",
  messagingSenderId:
    process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "761659035087",
  appId:
    process.env.NEXT_PUBLIC_FIREBASE_APP_ID ||
    "1:761659035087:web:5ff170217d93569cc656ba",
  measurementId:
    process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || "G-NK4BJCX1NP",
};

function getFirebaseClientApp(): FirebaseApp {
  return getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
}

export function subscribeAuth(callback: (user: User | null) => void): () => void {
  const auth = getAuth(getFirebaseClientApp());
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGoogle(): Promise<User> {
  const auth = getAuth(getFirebaseClientApp());
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const cred = await signInWithPopup(auth, provider);
  return cred.user;
}

export async function signOutUser(): Promise<void> {
  const auth = getAuth(getFirebaseClientApp());
  await signOut(auth);
}

export async function getCurrentIdToken(): Promise<string | null> {
  const auth = getAuth(getFirebaseClientApp());
  const user = auth.currentUser;
  if (!user) return null;
  return user.getIdToken();
}
