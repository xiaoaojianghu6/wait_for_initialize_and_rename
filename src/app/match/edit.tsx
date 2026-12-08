"use client";

/**
 * 编辑信息卡：独立子页。首屏只呈现信息卡，表单收在这里。
 */

import { useState } from "react";
import { GENDERS, GRADES, TAGS, type Profile } from "@/matching/profile";
import { call, messageOf } from "./client";
import { Chip, TopBar, hint, input, primaryBtn } from "./ui";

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
  const [intro, setIntro] = useState(me?.intro ?? "");
  const [tags, setTags] = useState<string[]>(me?.tags ?? []);
  const [saving, setSaving] = useState(false);

  function toggleTag(tag: string) {
    setTags((now) => (now.includes(tag) ? now.filter((t) => t !== tag) : [...now, tag]));
  }

  async function save() {
    setSaving(true);
    try {
      const saved = await call<Profile>("/api/profiles", viewer, {
        method: "POST",
        body: JSON.stringify({ name, grade, gender, major, intro, tags, contact }),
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
            className={`${input} mt-xs min-h-[4rem]`}
            placeholder="例：喜欢看电影和打羽毛球，周末常泡图书馆"
            value={intro}
            onChange={(event) => setIntro(event.target.value)}
          />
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
