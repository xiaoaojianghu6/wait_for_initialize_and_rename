"use client";

/**
 * 编辑信息卡：独立子页。首屏只呈现信息卡，表单收在这里。
 *
 * 头像和背景墙从站内备好的图里挑（演示不联网）；自我介绍是一段自由排版的文字，
 * 想分几段、写什么由本人决定，界面不替它分小标题。
 */

import { useState } from "react";
import { GENDERS, GRADES, TAGS, type Profile } from "@/matching/profile";
import { call, messageOf } from "./client";
import { Chip, TopBar, hint, input, primaryBtn } from "./ui";

const AVATARS = Array.from({ length: 8 }, (_, i) => `/avatars/a${i + 1}.jpg`);
const COVERS = Array.from({ length: 8 }, (_, i) => `/covers/c${i + 1}.jpg`);

export function EditProfileScreen({
  viewer,
  me,
  onSaved,
  onCancel,
  onError,
}: {
  viewer: string;
  me: Profile | null;
  onSaved: (saved: Profile) => void;
  onCancel: () => void;
  onError: (message: string) => void;
}) {
  const [name, setName] = useState(me?.name ?? "");
  const [contact, setContact] = useState(me?.contact ?? "");
  const [grade, setGrade] = useState(me?.grade ?? "");
  const [gender, setGender] = useState(me?.gender ?? "");
  const [major, setMajor] = useState(me?.major ?? "");
  const [story, setStory] = useState(me?.story ?? "");
  const [tags, setTags] = useState<string[]>(me?.tags ?? []);
  const [avatar, setAvatar] = useState<string | null>(me?.avatar ?? null);
  const [cover, setCover] = useState<string | null>(me?.cover ?? null);
  const [saving, setSaving] = useState(false);

  function toggleTag(tag: string) {
    setTags((now) => (now.includes(tag) ? now.filter((t) => t !== tag) : [...now, tag]));
  }

  async function save() {
    setSaving(true);
    try {
      const saved = await call<Profile>("/api/profiles", viewer, {
        method: "POST",
        body: JSON.stringify({ name, grade, gender, major, story, tags, avatar, cover, contact }),
      });
      onSaved(saved);
    } catch (error) {
      onError(messageOf(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <TopBar title={me ? "编辑信息卡" : "建信息卡"} onBack={onCancel} />

      <div className="px-md py-md">
        <p className={hint}>信息卡会跟着你的条目一起给对方看。联系方式只在你和对方撮合成功后才公开。</p>

        <div className="mt-md">
          <p className={hint}>头像</p>
          <div className="mt-xs flex gap-sm overflow-x-auto pb-xs">
            <button
              type="button"
              onClick={() => setAvatar(null)}
              aria-pressed={avatar === null}
              className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-full border text-xs ${
                avatar === null ? "border-primary text-primary" : "border-text/20 text-text/50"
              }`}
            >
              首字
            </button>
            {AVATARS.map((src, i) => (
              <button
                key={src}
                type="button"
                onClick={() => setAvatar(src)}
                aria-pressed={avatar === src}
                aria-label={`头像 ${i + 1}`}
                className={`h-14 w-14 shrink-0 overflow-hidden rounded-full ${
                  avatar === src ? "ring-2 ring-primary" : ""
                }`}
              >
                <img src={src} alt="" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        </div>

        <div className="mt-md">
          <p className={hint}>背景墙</p>
          <div className="mt-xs flex gap-sm overflow-x-auto pb-xs">
            <button
              type="button"
              onClick={() => setCover(null)}
              aria-pressed={cover === null}
              className={`h-14 w-24 shrink-0 rounded-md border text-xs ${
                cover === null ? "border-primary text-primary" : "border-text/20 text-text/50"
              }`}
            >
              不用
            </button>
            {COVERS.map((src, i) => (
              <button
                key={src}
                type="button"
                onClick={() => setCover(src)}
                aria-pressed={cover === src}
                aria-label={`背景墙 ${i + 1}`}
                className={`h-14 w-24 shrink-0 overflow-hidden rounded-md ${
                  cover === src ? "ring-2 ring-primary" : ""
                }`}
              >
                <img src={src} alt="" className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
          <p className="mt-xs text-xs leading-4 text-text/50">
            图片来自开放授权图库，署名与许可证见{" "}
            <a href="/IMAGE-CREDITS.md" target="_blank" rel="noreferrer" className="underline">
              图片来源清单
            </a>
            。
          </p>
        </div>

        <label className="mt-md block">
          <span className={hint}>名字（必填）</span>
          <input
            className={`${input} mt-xs`}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>

        <label className="mt-md block">
          <span className={hint}>联系方式（必填）</span>
          <input
            className={`${input} mt-xs`}
            placeholder="微信 / 手机号"
            value={contact}
            onChange={(event) => setContact(event.target.value)}
          />
        </label>

        <div className="mt-md grid grid-cols-2 gap-sm">
          <label className="block">
            <span className={hint}>年级</span>
            <select
              className={`${input} mt-xs`}
              value={grade}
              onChange={(event) => setGrade(event.target.value)}
            >
              <option value="">不填</option>
              {GRADES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={hint}>性别</span>
            <select
              className={`${input} mt-xs`}
              value={gender}
              onChange={(event) => setGender(event.target.value)}
            >
              <option value="">不填</option>
              {GENDERS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="mt-md block">
          <span className={hint}>专业</span>
          <input
            className={`${input} mt-xs`}
            value={major}
            onChange={(event) => setMajor(event.target.value)}
          />
        </label>

        <label className="mt-md block">
          <span className={hint}>自我介绍</span>
          <textarea
            className={`${input} mt-xs min-h-[9rem]`}
            placeholder="想写什么写什么：哪里人、平时在做什么、手里有什么家伙、玩什么、想找什么样的搭子。空一行就是新的一段。"
            value={story}
            onChange={(event) => setStory(event.target.value)}
          />
          <p className="mt-xs text-xs leading-4 text-text/50">空行分段。界面不会替你加小标题，怎么写由你定。</p>
        </label>

        <div className="mt-md">
          <p className={hint}>兴趣标签</p>
          <div className="mt-xs flex flex-wrap gap-xs">
            {TAGS.map((tag) => (
              <Chip key={tag} on={tags.includes(tag)} onClick={() => toggleTag(tag)}>
                {tag}
              </Chip>
            ))}
          </div>
        </div>

        <button
          type="button"
          className={`${primaryBtn} mt-lg`}
          disabled={saving}
          onClick={() => void save()}
        >
          {saving ? "保存中…" : "保存"}
        </button>
      </div>
    </div>
  );
}
