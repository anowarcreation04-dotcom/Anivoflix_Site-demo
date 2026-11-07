import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronDown, LogOut, MessageCircle, Reply, Send, Trash2 } from "lucide-react";
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from "firebase/auth";
import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  updateDoc,
  writeBatch,
  type DocumentData,
  type QueryDocumentSnapshot,
} from "firebase/firestore";
import { toast } from "sonner";
import { ADMIN_EMAIL } from "@/lib/firebase";
import { getCommentsServices, isCommentsConfigured } from "@/lib/commentsFirebase";

const BODY_FONT = { fontFamily: "'Hind Siliguri', 'Noto Sans Bengali', sans-serif" } as const;
const HEAD_FONT = { fontFamily: "'Baloo Da 2', 'Hind Siliguri', 'Noto Sans Bengali', sans-serif" } as const;

const PAGE_SIZE = 15; // top-level comments loaded per page (keeps reads low)
const REPLY_LIMIT = 30; // replies loaded per comment
const MAX_LENGTH = 500;
const COOLDOWN_MS = 10_000;

type CommentItem = {
  id: string;
  user_id: string;
  user_name: string;
  user_photo: string | null;
  text: string;
  created_at: Date | null;
  reply_count: number;
  reacts: Record<string, string>; // { [userId]: reactionKey }
};
type ReplyItem = Omit<CommentItem, "reply_count">;

const toBn = (n: number) => String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);

function timeAgo(date: Date | null): string {
  if (!date) return "এইমাত্র";
  const s = Math.floor((Date.now() - date.getTime()) / 1000);
  if (s < 60) return "এইমাত্র";
  const m = Math.floor(s / 60);
  if (m < 60) return `${toBn(m)} মিনিট আগে`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${toBn(h)} ঘণ্টা আগে`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${toBn(d)} দিন আগে`;
  return date.toLocaleDateString("bn-BD");
}

function readDate(value: any): Date | null {
  return value && typeof value.toDate === "function" ? value.toDate() : null;
}

function toComment(d: QueryDocumentSnapshot<DocumentData>): CommentItem {
  const x = d.data();
  return {
    id: d.id,
    user_id: x.user_id ?? "",
    user_name: x.user_name ?? "User",
    user_photo: x.user_photo ?? null,
    text: x.text ?? "",
    created_at: readDate(x.created_at),
    reply_count: typeof x.reply_count === "number" ? x.reply_count : 0,
    reacts: x.reacts && typeof x.reacts === "object" ? (x.reacts as Record<string, string>) : {},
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

const REACTIONS = [
  { key: "like", emoji: "👍" },
  { key: "love", emoji: "❤️" },
  { key: "haha", emoji: "😂" },
  { key: "wow", emoji: "😮" },
  { key: "sad", emoji: "😢" },
] as const;

function ReactionBar({
  reacts,
  uid,
  onReact,
}: {
  reacts: Record<string, string>;
  uid: string | null;
  onReact: (key: string) => void;
}) {
  const counts: Record<string, number> = {};
  Object.values(reacts).forEach((v) => {
    counts[v] = (counts[v] ?? 0) + 1;
  });
  const mine = uid ? reacts[uid] : undefined;

  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1">
      {REACTIONS.map((r) => {
        const n = counts[r.key] ?? 0;
        const active = mine === r.key;
        return (
          <button
            key={r.key}
            type="button"
            onClick={() => onReact(r.key)}
            aria-label={r.key}
            aria-pressed={active}
            className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 leading-none transition active:scale-90 ${
              active
                ? "border-pink-400/60 bg-pink-500/20 text-white"
                : n > 0
                  ? "border-white/15 bg-white/[0.06] text-white/80"
                  : "border-transparent bg-white/[0.03] text-white/60 hover:bg-white/10"
            }`}
          >
            <span className="text-[13px]">{r.emoji}</span>
            {n > 0 && (
              <span style={BODY_FONT} className="text-[11px] font-bold">
                {toBn(n)}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function Composer({
  user,
  placeholder,
  busy,
  autoFocus,
  onSubmit,
  onLogin,
  onCancel,
}: {
  user: User | null;
  placeholder: string;
  busy: boolean;
  autoFocus?: boolean;
  onSubmit: (text: string) => Promise<boolean>;
  onLogin: () => void;
  onCancel?: () => void;
}) {
  const [text, setText] = useState("");

  if (!user) {
    return (
      <button
        type="button"
        onClick={onLogin}
        style={BODY_FONT}
        className="w-full rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-[13px] font-bold text-white/85 transition hover:border-pink-400/50 hover:bg-pink-400/10 active:scale-[0.99]"
      >
        কমেন্ট করতে Google দিয়ে লগইন করুন
      </button>
    );
  }

  const submit = async () => {
    const ok = await onSubmit(text);
    if (ok) setText("");
  };

  return (
    <div className="flex items-start gap-2">
      <Avatar name={user.displayName || "U"} photo={user.photoURL} />
      <div className="min-w-0 flex-1">
        <textarea
          value={text}
          autoFocus={autoFocus}
          maxLength={MAX_LENGTH}
          rows={2}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder}
          style={BODY_FONT}
          className="w-full resize-none rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-[13px] text-white outline-none placeholder:text-white/35 focus:border-pink-400/50"
        />
        <div className="mt-1 flex items-center justify-between gap-2">
          <span className="text-[10px] text-white/35">
            {toBn(text.length)}/{toBn(MAX_LENGTH)}
          </span>
          <div className="flex items-center gap-2">
            {onCancel && (
              <button type="button" onClick={onCancel} style={BODY_FONT} className="px-2 py-1 text-[12px] font-bold text-white/55 hover:text-white">
                বাতিল
              </button>
            )}
            <button
              type="button"
              onClick={submit}
              disabled={busy || !text.trim()}
              style={BODY_FONT}
              className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-purple-600 to-pink-500 px-4 py-1.5 text-[12px] font-bold text-white transition active:scale-95 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" /> {busy ? "পাঠানো হচ্ছে..." : "পাঠান"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function CommentsSection({ movieId, onClose }: { movieId: string; onClose: () => void }) {
  const services = getCommentsServices();

  const [user, setUser] = useState<User | null>(null);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replies, setReplies] = useState<Record<string, ReplyItem[]>>({});
  const [loadingReplies, setLoadingReplies] = useState<string | null>(null);
  const lastDocRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const lastPostRef = useRef(0);

  const commentsPath = `posts/${movieId}/comments`;
  const isAdmin = Boolean(user?.email && user.email.toLowerCase() === ADMIN_EMAIL.toLowerCase());

  useEffect(() => {
    if (!services) return;
    return onAuthStateChanged(services.auth, (u) => setUser(u));
  }, []);

  const loadComments = async (more: boolean) => {
    if (!services) return;
    more ? setLoadingMore(true) : setLoading(true);
    try {
      const base = [orderBy("created_at", "desc"), limit(PAGE_SIZE)];
      const q =
        more && lastDocRef.current
          ? query(collection(services.db, commentsPath), orderBy("created_at", "desc"), startAfter(lastDocRef.current), limit(PAGE_SIZE))
          : query(collection(services.db, commentsPath), ...base);
      const snap = await getDocs(q);
      const items = snap.docs.map(toComment);
      lastDocRef.current = snap.docs[snap.docs.length - 1] ?? lastDocRef.current;
      setComments((prev) => (more ? [...prev, ...items] : items));
      setHasMore(snap.docs.length === PAGE_SIZE);
    } catch (error) {
      console.error("Failed to load comments:", error);
      toast.error("কমেন্ট লোড করা যায়নি");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    lastDocRef.current = null;
    setComments([]);
    setReplies({});
    setReplyTo(null);
    loadComments(false);
  }, [movieId]);

  const handleLogin = async () => {
    if (!services) return;
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    try {
      await signInWithPopup(services.auth, provider);
    } catch (error: any) {
      const code = error?.code as string | undefined;
      if (code === "auth/popup-blocked" || code === "auth/operation-not-supported-in-this-environment") {
        await signInWithRedirect(services.auth, provider);
        return;
      }
      if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
        console.error("Comment login failed:", error);
        toast.error("লগইন করা যায়নি");
      }
    }
  };

  const guardPost = (text: string): string | null => {
    const clean = text.trim();
    if (!services || !user || !clean) return null;
    if (Date.now() - lastPostRef.current < COOLDOWN_MS) {
      toast.error("একটু অপেক্ষা করে আবার কমেন্ট করুন");
      return null;
    }
    return clean.slice(0, MAX_LENGTH);
  };

  const authorFields = (u: User) => ({
    user_id: u.uid,
    user_name: (u.displayName || "User").slice(0, 80),
    user_photo: u.photoURL ?? null,
  });

  const postComment = async (text: string): Promise<boolean> => {
    const clean = guardPost(text);
    if (!clean || !services || !user) return false;
    setBusy(true);
    try {
      const author = authorFields(user);
      const ref = await addDoc(collection(services.db, commentsPath), {
        ...author,
        text: clean,
        reply_count: 0,
        created_at: serverTimestamp(),
      });
      lastPostRef.current = Date.now();
      setComments((prev) => [{ id: ref.id, ...author, text: clean, created_at: new Date(), reply_count: 0, reacts: {} }, ...prev]);
      return true;
    } catch (error) {
      console.error("Failed to post comment:", error);
      toast.error("কমেন্ট পাঠানো যায়নি");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const postReply = async (parentId: string, text: string): Promise<boolean> => {
    const clean = guardPost(text);
    if (!clean || !services || !user) return false;
    setBusy(true);
    try {
      const author = authorFields(user);
      const batch = writeBatch(services.db);
      const replyRef = doc(collection(services.db, `${commentsPath}/${parentId}/replies`));
      batch.set(replyRef, { ...author, text: clean, created_at: serverTimestamp() });
      batch.update(doc(services.db, `${commentsPath}/${parentId}`), { reply_count: increment(1) });
      await batch.commit();
      lastPostRef.current = Date.now();
      setReplies((prev) => ({
        ...prev,
        [parentId]: [...(prev[parentId] ?? []), { id: replyRef.id, ...author, text: clean, created_at: new Date(), reacts: {} }],
      }));
      setComments((prev) => prev.map((c) => (c.id === parentId ? { ...c, reply_count: c.reply_count + 1 } : c)));
      setReplyTo(null);
      return true;
    } catch (error) {
      console.error("Failed to post reply:", error);
      toast.error("রিপ্লাই পাঠানো যায়নি");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const toggleReplies = async (commentId: string) => {
    if (replies[commentId]) {
      setReplies((prev) => {
        const next = { ...prev };
        delete next[commentId];
        return next;
      });
      return;
    }
    if (!services) return;
    setLoadingReplies(commentId);
    try {
      const snap = await getDocs(
        query(collection(services.db, `${commentsPath}/${commentId}/replies`), orderBy("created_at", "asc"), limit(REPLY_LIMIT)),
      );
      setReplies((prev) => ({ ...prev, [commentId]: snap.docs.map((d) => toComment(d)) }));
    } catch (error) {
      console.error("Failed to load replies:", error);
      toast.error("রিপ্লাই লোড করা যায়নি");
    } finally {
      setLoadingReplies(null);
    }
  };

  const removeComment = async (commentId: string) => {
    if (!services || !window.confirm("কমেন্টটি মুছে ফেলবেন?")) return;
    try {
      await deleteDoc(doc(services.db, `${commentsPath}/${commentId}`));
      setComments((prev) => prev.filter((c) => c.id !== commentId));
    } catch (error) {
      console.error("Failed to delete comment:", error);
      toast.error("মোছা যায়নি");
    }
  };

  const removeReply = async (parentId: string, replyId: string) => {
    if (!services || !window.confirm("রিপ্লাইটি মুছে ফেলবেন?")) return;
    try {
      await deleteDoc(doc(services.db, `${commentsPath}/${parentId}/replies/${replyId}`));
      setReplies((prev) => ({ ...prev, [parentId]: (prev[parentId] ?? []).filter((r) => r.id !== replyId) }));
    } catch (error) {
      console.error("Failed to delete reply:", error);
      toast.error("মোছা যায়নি");
    }
  };

  const nextReacts = (reacts: Record<string, string>, uid: string, type: string) => {
    const next = { ...reacts };
    if (next[uid] === type) delete next[uid];
    else next[uid] = type;
    return next;
  };

  const reactComment = async (c: CommentItem, type: string) => {
    if (!services) return;
    if (!user) {
      toast.error("রিয়েক্ট দিতে আগে লগইন করুন");
      handleLogin();
      return;
    }
    const before = c.reacts;
    const next = nextReacts(before, user.uid, type);
    setComments((prev) => prev.map((x) => (x.id === c.id ? { ...x, reacts: next } : x)));
    try {
      await updateDoc(doc(services.db, `${commentsPath}/${c.id}`), {
        [`reacts.${user.uid}`]: next[user.uid] ?? deleteField(),
      });
    } catch (error) {
      console.error("Failed to react:", error);
      setComments((prev) => prev.map((x) => (x.id === c.id ? { ...x, reacts: before } : x)));
      toast.error("রিয়েক্ট করা যায়নি");
    }
  };

  const reactReply = async (parentId: string, r: ReplyItem, type: string) => {
    if (!services) return;
    if (!user) {
      toast.error("রিয়েক্ট দিতে আগে লগইন করুন");
      handleLogin();
      return;
    }
    const before = r.reacts;
    const next = nextReacts(before, user.uid, type);
    const setFor = (reacts: Record<string, string>) =>
      setReplies((prev) => ({
        ...prev,
        [parentId]: (prev[parentId] ?? []).map((x) => (x.id === r.id ? { ...x, reacts } : x)),
      }));
    setFor(next);
    try {
      await updateDoc(doc(services.db, `${commentsPath}/${parentId}/replies/${r.id}`), {
        [`reacts.${user.uid}`]: next[user.uid] ?? deleteField(),
      });
    } catch (error) {
      console.error("Failed to react:", error);
      setFor(before);
      toast.error("রিয়েক্ট করা যায়নি");
    }
  };

  const canDelete = (ownerId: string) => Boolean(user && (user.uid === ownerId || isAdmin));

  return (
    <div className="rounded-xl border border-purple-500/25 bg-gradient-to-b from-purple-500/[0.08] to-white/[0.02] p-3 shadow-[0_0_24px_-14px_rgba(168,85,247,0.45)]">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-purple-600 to-pink-500 shadow-md shadow-pink-500/25">
            <MessageCircle size={12} className="text-white" />
          </span>
          <h3
            style={HEAD_FONT}
            className="bg-gradient-to-r from-white via-purple-200 to-pink-300 bg-clip-text text-sm font-extrabold text-transparent"
          >
            কমেন্ট
          </h3>
        </div>
        <div className="flex items-center gap-2">
          {user && services && (
            <button
              type="button"
              onClick={() => signOut(services.auth)}
              style={BODY_FONT}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-white/45 hover:text-white"
            >
              <LogOut className="h-3 w-3" /> লগআউট
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            style={BODY_FONT}
            className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-bold text-white/85 transition hover:border-pink-400/40 active:scale-95"
          >
            <ArrowLeft className="h-3 w-3" /> এপিসোড
          </button>
        </div>
      </div>

      {!isCommentsConfigured || !services ? (
        <p style={BODY_FONT} className="py-4 text-center text-[13px] text-white/55">
          কমেন্ট সিস্টেম এখনও চালু করা হয়নি।
        </p>
      ) : (
        <>
          <Composer user={user} placeholder="আপনার মতামত লিখুন..." busy={busy} onSubmit={postComment} onLogin={handleLogin} />

          <div className="mt-4 space-y-4">
            {loading ? (
              <p style={BODY_FONT} className="py-4 text-center text-[13px] text-white/45">লোড হচ্ছে...</p>
            ) : comments.length === 0 ? (
              <p style={BODY_FONT} className="py-4 text-center text-[13px] text-white/45">
                এখনও কোনো কমেন্ট নেই। প্রথম কমেন্টটি আপনিই করুন!
              </p>
            ) : (
              comments.map((c) => (
                <div key={c.id} className="flex items-start gap-2">
                  <Avatar name={c.user_name} photo={c.user_photo} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2">
                      <span style={BODY_FONT} className="text-[12.5px] font-bold text-white">{c.user_name}</span>
                      <span style={BODY_FONT} className="text-[10.5px] text-white/40">{timeAgo(c.created_at)}</span>
                    </div>
                    <p style={BODY_FONT} className="mt-0.5 whitespace-pre-line break-words text-[13px] leading-[1.55] text-white/80">
                      {c.text}
                    </p>

                    <ReactionBar reacts={c.reacts} uid={user?.uid ?? null} onReact={(k) => reactComment(c, k)} />

                    <div className="mt-1 flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setReplyTo(replyTo === c.id ? null : c.id)}
                        style={BODY_FONT}
                        className="inline-flex items-center gap-1 text-[11.5px] font-bold text-pink-300 hover:text-pink-200"
                      >
                        <Reply className="h-3 w-3" /> রিপ্লাই
                      </button>
                      {c.reply_count > 0 && (
                        <button
                          type="button"
                          onClick={() => toggleReplies(c.id)}
                          style={BODY_FONT}
                          className="inline-flex items-center gap-1 text-[11.5px] font-bold text-white/55 hover:text-white"
                        >
                          <ChevronDown className={`h-3 w-3 transition-transform ${replies[c.id] ? "rotate-180" : ""}`} />
                          {loadingReplies === c.id
                            ? "লোড হচ্ছে..."
                            : replies[c.id]
                              ? "রিপ্লাই লুকান"
                              : `${toBn(c.reply_count)}টি রিপ্লাই দেখুন`}
                        </button>
                      )}
                      {canDelete(c.user_id) && (
                        <button
                          type="button"
                          onClick={() => removeComment(c.id)}
                          aria-label="মুছুন"
                          className="inline-flex items-center text-white/35 hover:text-red-400"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>

                    {replyTo === c.id && (
                      <div className="mt-2">
                        <Composer
                          user={user}
                          autoFocus
                          placeholder={`${c.user_name} কে রিপ্লাই দিন...`}
                          busy={busy}
                          onSubmit={(t) => postReply(c.id, t)}
                          onLogin={handleLogin}
                          onCancel={() => setReplyTo(null)}
                        />
                      </div>
                    )}

                    {replies[c.id] && replies[c.id].length > 0 && (
                      <div className="mt-3 space-y-3 border-l border-white/10 pl-3">
                        {replies[c.id].map((r) => (
                          <div key={r.id} className="flex items-start gap-2">
                            <Avatar name={r.user_name} photo={r.user_photo} />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-x-2">
                                <span style={BODY_FONT} className="text-[12px] font-bold text-white">{r.user_name}</span>
                                <span style={BODY_FONT} className="text-[10.5px] text-white/40">{timeAgo(r.created_at)}</span>
                                {canDelete(r.user_id) && (
                                  <button
                                    type="button"
                                    onClick={() => removeReply(c.id, r.id)}
                                    aria-label="মুছুন"
                                    className="text-white/35 hover:text-red-400"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                              <p style={BODY_FONT} className="mt-0.5 whitespace-pre-line break-words text-[12.5px] leading-[1.55] text-white/80">
                                {r.text}
                              </p>
                              <ReactionBar reacts={r.reacts} uid={user?.uid ?? null} onReact={(k) => reactReply(c.id, r, k)} />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {hasMore && !loading && (
            <button
              type="button"
              onClick={() => loadComments(true)}
              disabled={loadingMore}
              style={BODY_FONT}
              className="mt-4 w-full rounded-full border border-white/10 bg-white/5 py-2 text-[12px] font-bold text-pink-300 transition hover:border-pink-400/40 active:scale-[0.99] disabled:opacity-50"
            >
              {loadingMore ? "লোড হচ্ছে..." : "আরও কমেন্ট দেখুন"}
            </button>
          )}
        </>
      )}
    </div>
  );
}
