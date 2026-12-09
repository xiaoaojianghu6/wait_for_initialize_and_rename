"use client";

/**
 * 编辑信息卡：独立子页。首屏只呈现信息卡，表单收在这里。
 */

import { useState } from "react";
import { GENDERS, GRADES, TAGS, type Profile } from "@/matching/profile";
import type { Abilities } from "@/matching/strategy-types";
import { call, messageOf } from "./client";
import { Chip, TopBar, hint, input, primaryBtn } from "./ui";
import { AbilityFields } from "./structured-fields";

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
  const [abilities, setAbilities] = useState<Abilities>(me?.abilities ?? {});

  function toggleTag(tag: string) {
    setTags((now) => (now.includes(tag) ? now.filter((t) => t !== tag) : [...now, tag]));
  }

  async function save() {
    setSaving(true);
    try {
      const saved = await call<Profile>("/api/profiles", viewer, {
        method: "POST",
        body: JSON.stringify({ name, grade, gender, major, intro, tags, contact, abilities }),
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
        <p className={hint}>信息卡会随条目展示。当前是没有登录认证的演示环境，请填写 demo-invalid-your-id 这类虚构联系方式，不要填写真实手机号、微信号或其他个人联系方式。</p>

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
            placeholder="demo-invalid-your-id"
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
          <span className={hint}>专业（仅展示，不代表能力）</span>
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

        <details className="mt-lg rounded-md border border-text/10 p-sm">
          <summary className="cursor-pointer text-sm text-primary">更多兴趣与合作资料（全部选填）</summary>
          <p className="mt-xs text-xs text-text/60">普通活动和普通社团不要求能力档案。仅在你希望申请岗位或项目时，补充相关角色、技能与经历。</p>
          <AbilityFields value={abilities} onChange={setAbilities} />
        </details>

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
