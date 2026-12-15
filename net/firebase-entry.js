// Bundled by build.py with esbuild into an IIFE: the Firebase pieces Farewell's online play uses.
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged, connectAuthEmulator } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, doc, setDoc, getDoc, updateDoc, onSnapshot, collection, query, orderBy, runTransaction, serverTimestamp } from 'firebase/firestore';
globalThis.FWFirebase = { initializeApp, getAuth, signInAnonymously, onAuthStateChanged, connectAuthEmulator, getFirestore, connectFirestoreEmulator, doc, setDoc, getDoc, updateDoc, onSnapshot, collection, query, orderBy, runTransaction, serverTimestamp };
