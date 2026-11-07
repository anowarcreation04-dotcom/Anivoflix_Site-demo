import { useEffect, useRef, useState } from "react";
import { ChevronDown, LogIn, MessageCircle, RefreshCw, Reply, Send, Trash2 } from "lucide-react";
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from "firebase/auth";
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  writeBatch,
  type DocumentData,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { toast } from "sonner";
import { db as mainDb, isAdminUser } from "@/lib/firebase";
import { getCommentsServices, isCommentsConfigured } from "@/lib/commentsFirebase";

const PAGE_SIZE = 20;
const REPLY_LIMIT = 50;

const EMOJI: Record<string, string> = { like: "👍", love: "❤️", haha: "😂", wow: "😮", sad: "😢" };

type Item = {
  id: string;
  movieId: string;
  user_id: string;
  user_name: string;
  user_photo: string | null;
  text: string;
  created_at: Date | null;
  reply_count: number;
  reacts: Record<string, string>;
};
type ReplyRow = Omit<Item, "movieId" | "reply_count">;

const readDate = (v: any): Date | null => (v && typeof v.toDate === "function" ? v.toDate() : null);
const fmt = (d: Date | null) => (d ? d.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "just now");

function toItem(d: QueryDocumentSnapshot<DocumentData>): Item {
  const x = d.data();
  return {
    id: d.id,
    movieId: d.ref.parent.parent?.id ?? "",
    user_id: x.user_id ?? "",
    user_name: x.user_name ?? "User",
    user_photo: x.user_photo ?? null,
    text: x.text ?? "",
    created_at: readDate(x.created_at),
    reply_count: typeof x.reply_count === "number" ? x.reply_count : 0,
    reacts: x.reacts && typeof x.reacts === "object" ? x.reacts : {},
  };
}

function toReply(d: QueryDocumentSnapshot<DocumentData>): ReplyRow {
  const x = d.data();
  return {
    id: d.id,
    user_id: x.user_id ?? "",
    user_name: x.user_name ?? "User",
    user_photo: x.user_photo ?? null,
    text: x.text ?? "",
    created_at: readDate(x.created_at),
    reacts: x.reacts && typeof x.reacts === "object" ? x.reacts : {},
  };
}

function Avatar({ name, photo }: { name: string; photo: string | null }) {
  if (photo) {
    return <img src={photo} alt="" referrerPolicy="no-referrer" className="h-8 w-8 shrink-0 rounded-full object-cover" />;
  }
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-purple-600 to-pink-500 text-xs font-bold text-white">
      {(name || "U").charAt(0).toUpperCase()}
    </span>
  );
}

function ReactSummary({ reacts }: { reacts: Record<string, string> }) {
  const counts: Record<string, number> = {};
  Object.values(reacts).forEach((v) => {
    counts[v] = (counts[v] ?? 0) + 1;
  });
  const entries = Object.entries(counts);
  if (entries.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {entries.map(([k, n]) => (
        <span key={k} className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-1.5 py-0.5 text-[11px] text-white/80">
          {EMOJI[k] ?? k} {n}
        </span>
      ))}
    </div>
  );
}

export function AdminComments() {
  const services = getCommentsServices();

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [replies, setReplies] = useState<Record<string, ReplyRow[]>>({});
  const [replyBox, setReplyBox] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [busy, setBusy] = useState(false);
  const lastDocRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const requestedTitles = useRef<Set<string>>(new Set());

  const isAdmin = isAdminUser(user);

  useEffect(() => {
    if (!services) {
      setAuthReady(true);
      return;
    }
    return onAuthStateChanged(services.auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
  }, []);

  const loadTitles = async (movieIds: string[]) => {
    const fresh = movieIds.filter((id) => id && !requestedTitles.current.has(id));
    fresh.forEach((id) => requestedTitles.current.add(id));
    if (fresh.length === 0) return;
    const entries = await Promise.all(
      fresh.map(async (id) => {
        try {
          const snap = await getDoc(doc(mainDb, "movies", id));
          return [id, (snap.exists() ? (snap.data().title as string) : null) ?? id] as const;
        } catch {
          return [id, id] as const;
        }
      }),
    );
    setTitles((prev) => ({ ...prev, ...Object.fromEntries(entries) }));
  };

  const load = async (more: boolean) => {
    if (!services) return;
    more ? setLoadingMore(true) : setLoading(true);
    setError(null);
    try {
      const base = collectionGroup(services.db, "comments");
      const q =
        more && lastDocRef.current
          ? query(base, orderBy("created_at", "desc"), startAfter(lastDocRef.current), limit(PAGE_SIZE))
          : query(base, orderBy("created_at", "desc"), limit(PAGE_SIZE));
      const snap = await getDocs(q);
      const rows = snap.docs.map(toItem);
      lastDocRef.current = snap.docs[snap.docs.length - 1] ?? lastDocRef.current;
      setItems((prev) => (more ? [...prev, ...rows] : rows));
      setHasMore(snap.docs.length === PAGE_SIZE);
      loadTitles(rows.map((r) => r.movieId));
    } catch (e: any) {
      console.error("Admin comments load failed:", e);
      setError(
        e?.code === "failed-precondition"
          ? "Firestore index দরকার। Browser console এ যে লিংক এসেছে সেটা খুলে Index তৈরি করুন (collection group: comments, field: created_at)।"
          : "কমেন্ট লোড করা যায়নি। Firestore rules আপডেট করা আছে কিনা দেখুন।",
      );
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    if (isAdmin) {
      lastDocRef.current = null;
      load(false);
    } else {
      setItems([]);
    }
  }, [isAdmin]);

  const handleLogin = async () => {
    if (!services) return;
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    try {
      await signInWithPopup(services.auth, provider);
    } catch (e: any) {
      const code = e?.code as string | undefined;
      if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
        await signInWithRedirect(services.auth, provider);
        return;
      }
      if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
        toast.error("লগইন করা যায়নি");
      }
    }
  };

  const toggleReplies = async (c: Item) => {
    if (replies[c.id]) {
      setReplies((prev) => {
        const next = { ...prev };
        delete next[c.id];
        return next;
      });
      return;
    }
    if (!services) return;
    try {
      const snap = await getDocs(
        query(collection(services.db, `posts/${c.movieId}/comments/${c.id}/replies`), orderBy("created_at", "asc"), limit(REPLY_LIMIT)),
      );
      setReplies((prev) => ({ ...prev, [c.id]: snap.docs.map(toReply) }));
    } catch (e) {
      console.error(e);
      toast.error("রিপ্লাই লোড করা যায়নি");
    }
  };

  const sendReply = async (c: Item) => {
    const text = replyText.trim();
    if (!services || !user || !text) return;
    setBusy(true);
    try {
      const batch = writeBatch(services.db);
      const ref = doc(collection(services.db, `posts/${c.movieId}/comments/${c.id}/replies`));
      const author = {
        user_id: user.uid,
        user_name: (user.displayName || "Admin").slice(0, 80),
        user_photo: user.photoURL ?? null,
      };
      batch.set(ref, { ...author, text: text.slice(0, 500), created_at: serverTimestamp() });
      batch.update(doc(services.db, `posts/${c.movieId}/comments/${c.id}`), { reply_count: increment(1) });
      await batch.commit();
      setReplies((prev) =>
        prev[c.id] ? { ...prev, [c.id]: [...prev[c.id], { id: ref.id, ...author, text, created_at: new Date(), reacts: {} }] } : prev,
      );
      setItems((prev) => prev.map((x) => (x.id === c.id ? { ...x, reply_count: x.reply_count + 1 } : x)));
      setReplyText("");
      setReplyBox(null);
      toast.success("রিপ্লাই দেওয়া হয়েছে");
    } catch (e) {
      console.error(e);
      toast.error("রিপ্লাই পাঠানো যায়নি");
    } finally {
      setBusy(false);
    }
  };

  const removeComment = async (c: Item) => {
    if (!services || !window.confirm("এই কমেন্ট (এবং এর সব রিপ্লাই) মুছে ফেলবেন?")) return;
    try {
      const repliesSnap = await getDocs(collection(services.db, `posts/${c.movieId}/comments/${c.id}/replies`));
      const batch = writeBatch(services.db);
      repliesSnap.docs.slice(0, 450).forEach((d) => batch.delete(d.ref));
      batch.delete(doc(services.db, `posts/${c.movieId}/comments/${c.id}`));
      await batch.commit();
      setItems((prev) => prev.filter((x) => x.id !== c.id));
      toast.success("কমেন্ট মুছে ফেলা হয়েছে");
    } catch (e) {
      console.error(e);
      toast.error("মোছা যায়নি");
    }
  };

  const removeReply = async (c: Item, r: ReplyRow) => {
    if (!services || !window.confirm("এই রিপ্লাই মুছে ফেলবেন?")) return;
    try {
      const batch = writeBatch(services.db);
      batch.delete(doc(services.db, `posts/${c.movieId}/comments/${c.id}/replies/${r.id}`));
      batch.update(doc(services.db, `posts/${c.movieId}/comments/${c.id}`), { reply_count: increment(-1) });
      await batch.commit();
      setReplies((prev) => ({ ...prev, [c.id]: (prev[c.id] ?? []).filter((x) => x.id !== r.id) }));
      setItems((prev) => prev.map((x) => (x.id === c.id ? { ...x, reply_count: Math.max(0, x.reply_count - 1) } : x)));
    } catch (e) {
      console.error(e);
      toast.error("মোছা যায়নি");
    }
  };

  if (!isCommentsConfigured || !services) {
    return <p className="py-6 text-center text-sm text-white/55">কমেন্ট সিস্টেম এখনও কনফিগার করা হয়নি।</p>;
  }

  if (!authReady) {
    return <p className="py-6 text-center text-sm text-white/45">Loading...</p>;
  }

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-center">
        <MessageCircle className="mx-auto mb-3 h-8 w-8 text-pink-400" />
        <p className="text-sm font-bold text-white">কমেন্ট ম্যানেজ করতে অ্যাডমিন অ্যাকাউন্টে লগইন করুন</p>
        <p className="mt-1 text-xs text-white/50">কমেন্টের ডাটাবেস আলাদা, তাই এখানে আলাদা করে একবার লগইন লাগবে।</p>
        {user && <p className="mt-2 text-xs text-red-300">{user.email} অ্যাডমিন অ্যাকাউন্ট নয়।</p>}
        <button
          type="button"
          onClick={user ? () => signOut(services.auth).then(handleLogin) : handleLogin}
          className="mt-4 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2 text-xs font-bold text-black active:scale-95"
        >
          <LogIn className="h-3.5 w-3.5" /> Google দিয়ে লগইন
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-white/50">সব মুভি/সিরিজের কমেন্ট, নতুন আগে।</p>
        <button
          type="button"
          onClick={() => {
            lastDocRef.current = null;
            load(false);
          }}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-bold text-white/80 active:scale-95"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} /> Refresh
        </button>
      </div>

      {error && <p className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">{error}</p>}

      {loading ? (
        <p className="py-6 text-center text-sm text-white/45">Loading...</p>
      ) : items.length === 0 && !error ? (
        <p className="py-6 text-center text-sm text-white/45">এখনও কোনো কমেন্ট নেই।</p>
      ) : (
        <div className="space-y-3">
          {items.map((c) => (
            <div key={`${c.movieId}/${c.id}`} className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
              <p className="mb-2 truncate text-[11px] font-bold uppercase tracking-wider text-pink-300">
                {titles[c.movieId] ?? c.movieId}
              </p>
              <div className="flex items-start gap-2">
                <Avatar name={c.user_name} photo={c.user_photo} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2">
                    <span className="text-[13px] font-bold text-white">{c.user_name}</span>
                    <span className="text-[10.5px] text-white/40">{fmt(c.created_at)}</span>
                  </div>
                  <p className="mt-0.5 whitespace-pre-line break-words text-[13px] leading-relaxed text-white/80">{c.text}</p>
                  <div className="mt-1.5">
                    <ReactSummary reacts={c.reacts} />
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setReplyBox(replyBox === c.id ? null : c.id);
                        setReplyText("");
                      }}
                      className="inline-flex items-center gap-1 text-[12px] font-bold text-pink-300 hover:text-pink-200"
                    >
                      <Reply className="h-3 w-3" /> Reply
                    </button>
                    {c.reply_count > 0 && (
                      <button
                        type="button"
                        onClick={() => toggleReplies(c)}
                        className="inline-flex items-center gap-1 text-[12px] font-bold text-white/55 hover:text-white"
                      >
                        <ChevronDown className={`h-3 w-3 transition-transform ${replies[c.id] ? "rotate-180" : ""}`} />
                        {replies[c.id] ? "Hide replies" : `${c.reply_count} replies`}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => removeComment(c)}
                      className="ml-auto inline-flex items-center gap-1 rounded-full border border-red-500/30 px-2.5 py-1 text-[11px] font-bold text-red-300 hover:bg-red-500/10 active:scale-95"
                    >
                      <Trash2 className="h-3 w-3" /> Delete
                    </button>
                  </div>

                  {replyBox === c.id && (
                    <div className="mt-2">
                      <textarea
                        autoFocus
                        value={replyText}
                        maxLength={500}
                        rows={2}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder={`${c.user_name} কে রিপ্লাই দিন...`}
                        className="w-full resize-none rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-[13px] text-white outline-none placeholder:text-white/35 focus:border-pink-400/50"
                      />
                      <div className="mt-1 flex justify-end gap-2">
                        <button type="button" onClick={() => setReplyBox(null)} className="px-2 py-1 text-[12px] font-bold text-white/55 hover:text-white">
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => sendReply(c)}
                          disabled={busy || !replyText.trim()}
                          className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-purple-600 to-pink-500 px-4 py-1.5 text-[12px] font-bold text-white active:scale-95 disabled:opacity-40"
                        >
                          <Send className="h-3.5 w-3.5" /> {busy ? "Sending..." : "Send"}
                        </button>
                      </div>
                    </div>
                  )}

                  {replies[c.id] && replies[c.id].length > 0 && (
                    <div className="mt-3 space-y-3 border-l border-white/10 pl-3">
                      {replies[c.id].map((r) => (
                        <div key={r.id} className="flex items-start gap-2">
                          <Avatar name={r.user_name} photo={r.user_photo} />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-2">
                              <span className="text-[12.5px] font-bold text-white">{r.user_name}</span>
                              <span className="text-[10.5px] text-white/40">{fmt(r.created_at)}</span>
                              <button
                                type="button"
                                onClick={() => removeReply(c, r)}
                                aria-label="Delete reply"
                                className="ml-auto text-white/40 hover:text-red-400"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                            <p className="mt-0.5 whitespace-pre-line break-words text-[12.5px] leading-relaxed text-white/80">{r.text}</p>
                            <div className="mt-1">
                              <ReactSummary reacts={r.reacts} />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {hasMore && !loading && (
        <button
          type="button"
          onClick={() => load(true)}
          disabled={loadingMore}
          className="w-full rounded-full border border-white/10 bg-white/5 py-2 text-xs font-bold text-pink-300 active:scale-[0.99] disabled:opacity-50"
        >
          {loadingMore ? "Loading..." : "Load more"}
        </button>
      )}
    </div>
  );
}
