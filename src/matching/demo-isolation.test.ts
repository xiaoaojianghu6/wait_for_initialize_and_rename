import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const require = createRequire(import.meta.url);
const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const cli = require.resolve("tsx/cli");

for (const script of ["demo.ts","v02-demo.ts"]) {
  test(`演示隔离：${script} 不覆盖 cwd/data 和调用者指定的资料目录`, () => {
    const dir = mkdtempSync(join(tmpdir(),"renhe-demo-isolation-"));
    try {
      const defaultDir = join(dir,"data"), suppliedDir = join(dir,"existing-data");
      mkdirSync(defaultDir); mkdirSync(suppliedDir);
      const files = ["profiles.json","items.json","interests.json"];
      const sentinel = JSON.stringify([{id:"AUDIT_SENTINEL",marker:"must-survive-demo"}]);
      for(const folder of [defaultDir,suppliedDir])
        for(const file of files) writeFileSync(join(folder,file),sentinel);
      const child = spawnSync(process.execPath,[cli,join(repo,"scripts/renhe",script)],{
        cwd:dir,
        env:{...process.env,RENHE_DATA_DIR:suppliedDir,TSX_TSCONFIG_PATH:join(repo,"tsconfig.json")},
        encoding:"utf8",timeout:30_000,
      });
      assert.equal(child.status,0,`演示失败\n${child.stdout}\n${child.stderr}`);
      for(const folder of [defaultDir,suppliedDir])
        for(const file of files)
          assert.equal(readFileSync(join(folder,file),"utf8"),sentinel,`${script} 覆盖 ${folder}/${file}`);
      for(const folder of [defaultDir,suppliedDir])
        assert.throws(()=>readFileSync(join(folder,"renhe.json")),"演示不能往调用者目录写入新版快照");
    } finally {
      rmSync(dir,{recursive:true,force:true});
    }
  });
}
