import { initializeApp, getApps } from "firebase/app";
import { getFirestore, type Firestore } from "firebase/firestore";
import { getAuth, type Auth } from "firebase/auth";

// A SECOND Firebase project used only for comments, so the comments get their
// own free daily quota and never slow down the movie database.
// Paste the config of the new project here (Firebase Console > Project settings
// > Your apps > SDK setup and configuration > Config).
export const commentsFirebaseConfig = {
  apiKey: "AIzaSyBgxDh9kJtCRj-QPB2c1ahjZjN2CwiZIYc",
  authDomain: "anivoflix-f8eec.firebaseapp.com",
  projectId: "anivoflix-f8eec",
  storageBucket: "anivoflix-f8eec.firebasestorage.app",
  messagingSenderId: "413493599161",
  appId: "1:413493599161:web:5562dee714b43a52767468",
};

export const isCommentsConfigured = !commentsFirebaseConfig.apiKey.startsWith("PASTE");

type CommentsServices = { db: Firestore; auth: Auth };
let services: CommentsServices | null = null;

// Created only when somebody opens the comment section (never on the server).
export function getCommentsServices(): CommentsServices | null {
  if (typeof window === "undefined" || !isCommentsConfigured) return null;
  if (!services) {
    const app =
      getApps().find((a) => a.name === "comments") ??
      initializeApp(commentsFirebaseConfig, "comments");
    services = { db: getFirestore(app), auth: getAuth(app) };
  }
  return services;
}
