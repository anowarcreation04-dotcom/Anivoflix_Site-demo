import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  DEFAULT_ADBLOCK_NOTICE,
  fetchAdBlockNotice,
  saveAdBlockNotice,
  setAdBlockNoticeEnabled,
  type AdBlockNoticeSettings,
} from "@/lib/adblockNotice";

/** Admin panel editor for the ad blocker notice (shown inside the Notices tab). */
export function AdBlockNoticeManager() {
  const [settings, setSettings] = useState<AdBlockNoticeSettings>(DEFAULT_ADBLOCK_NOTICE);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchAdBlockNotice().then((s) => {
      setSettings(s);
      setLoading(false);
    });
  }, []);

  const toggleEnabled = async (value: boolean) => {
    const previous = settings.is_enabled;
    setSettings((s) => ({ ...s, is_enabled: value }));
    try {
      await setAdBlockNoticeEnabled(value);
      toast.success(value ? "Ad blocker notice ON" : "Ad blocker notice OFF");
    } catch (error) {
      console.error(error);
      setSettings((s) => ({ ...s, is_enabled: previous }));
      toast.error("Failed to update status");
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      await saveAdBlockNotice(settings);
      toast.success("Ad blocker notice saved");
    } catch (error) {
      console.error(error);
      toast.error("Failed to save ad blocker notice");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-5 bg-white/5 border border-white/10 rounded-2xl space-y-5">
      <div
        className={`flex items-center justify-between gap-4 rounded-xl border p-4 ${
          settings.is_enabled ? "border-emerald-500/30 bg-emerald-500/10" : "border-white/10 bg-black/30"
        }`}
      >
        <div>
          <h2 className="text-lg font-bold">Ad Blocker Notice</h2>
          <p className="text-xs mt-1">
            <span className={settings.is_enabled ? "text-emerald-400 font-bold" : "text-white/50 font-bold"}>
              {settings.is_enabled ? "● ON — অ্যাডব্লকার থাকলে নোটিশ আসবে" : "○ OFF — কোনো নোটিশ আসবে না"}
            </span>
          </p>
          <p className="text-[11px] text-white/40 mt-1">
            শুধু অ্যাডব্লকারওয়ালা ব্রাউজারে আসে। Switch চাপলেই সাথে সাথে চালু/বন্ধ হবে (Save লাগবে না)।
          </p>
        </div>
        <Switch disabled={loading} checked={settings.is_enabled} onCheckedChange={toggleEnabled} />
      </div>

      <div className="space-y-2">
        <Label className="text-xs text-white/60">ছোট লেবেল (উপরে, ফাঁকা রাখলে দেখাবে না)</Label>
        <Input
          value={settings.label}
          onChange={(e) => setSettings((s) => ({ ...s, label: e.target.value }))}
          placeholder="ATTENTION"
          className="bg-black/30 border-white/10 h-10 text-xs"
        />
      </div>

      <div className="space-y-2">
        <Label className="text-xs text-white/60">শিরোনাম</Label>
        <Input
          value={settings.title}
          onChange={(e) => setSettings((s) => ({ ...s, title: e.target.value }))}
          placeholder="অ্যাডব্লকার চালু আছে"
          className="bg-black/30 border-white/10 h-10 text-xs"
        />
      </div>

      <div className="space-y-2">
        <Label className="text-xs text-white/60">মেসেজ</Label>
        <Textarea
          value={settings.message}
          onChange={(e) => setSettings((s) => ({ ...s, message: e.target.value }))}
          rows={4}
          className="bg-black/30 border-white/10 text-xs"
        />
        <p className="text-[11px] text-white/40">
          কোনো অংশ লাল রঙে হাইলাইট করতে সেটা **এভাবে** দুই তারার ভেতরে লিখুন।
        </p>
      </div>

      <div className="space-y-2">
        <Label className="text-xs text-white/60">বাটনের লেখা (চাপলে পেজ রিলোড হয়ে আবার চেক করবে)</Label>
        <Input
          value={settings.button_text}
          onChange={(e) => setSettings((s) => ({ ...s, button_text: e.target.value }))}
          placeholder="বন্ধ করেছি, আবার চেক করুন"
          className="bg-black/30 border-white/10 h-10 text-xs"
        />
      </div>

      <Button disabled={loading || saving} onClick={save} className="w-full bg-white text-black hover:bg-white/90 font-bold">
        {saving ? "Saving..." : "Save Ad Blocker Notice"}
      </Button>
    </div>
  );
}
