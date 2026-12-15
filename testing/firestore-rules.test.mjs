import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, setDoc } from "firebase/firestore";

const projectId = "demo-daymark-rules";
let testEnv;

before(async () => {
  const rules = await readFile(new URL("../firestore.rules", import.meta.url), "utf8");
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: { rules },
  });
});

after(async () => {
  await testEnv?.cleanup();
});

const validCourse = {
  title: "模擬課程",
  weekday: 2,
  startTime: "09:00",
  endTime: "10:00",
  location: "模擬教室",
  instructor: "測試教師",
  createdAt: "2026-12-15T00:00:00.000Z",
  updatedAt: "2026-12-15T00:00:00.000Z",
};

test("owner can create a valid course with ISO timestamp strings", async () => {
  const db = testEnv.authenticatedContext("t015-test").firestore();
  await assertSucceeds(setDoc(doc(db, "users/t015-test/courses/course-1"), validCourse));
});

test("course create rejects malformed timestamp text", async () => {
  const db = testEnv.authenticatedContext("t015-test").firestore();
  await assertFails(setDoc(doc(db, "users/t015-test/courses/bad-time"), {
    ...validCourse,
    createdAt: "not-a-timestamp",
  }));
});

test("course create rejects an end time before its start time", async () => {
  const db = testEnv.authenticatedContext("t015-test").firestore();
  await assertFails(setDoc(doc(db, "users/t015-test/courses/reversed-time"), {
    ...validCourse,
    endTime: "08:59",
  }));
});

test("another UID cannot create a course under this user's path", async () => {
  const db = testEnv.authenticatedContext("other-user").firestore();
  await assertFails(setDoc(doc(db, "users/t015-test/courses/wrong-owner"), validCourse));
});

test("course item create rejects a missing parent course", async () => {
  const db = testEnv.authenticatedContext("t015-test").firestore();
  await assertFails(setDoc(doc(db, "users/t015-test/courseItems/item-1"), {
    courseId: "missing-course",
    title: "模擬作業",
    type: "assignment",
    dueDate: "2026-12-20",
    completed: false,
    createdAt: "2026-12-15T00:00:00.000Z",
    updatedAt: "2026-12-15T00:00:00.000Z",
  }));
});

test("course item create rejects notes longer than 500 characters", async () => {
  const db = testEnv.authenticatedContext("t015-test").firestore();
  await assertFails(setDoc(doc(db, "users/t015-test/courseItems/long-notes"), {
    courseId: "course-1",
    title: "模擬作業",
    type: "assignment",
    dueDate: "2026-12-20",
    completed: false,
    notes: "字".repeat(501),
    createdAt: "2026-12-15T00:00:00.000Z",
    updatedAt: "2026-12-15T00:00:00.000Z",
  }));
});

test("owner can create a valid course item referencing an existing course", async () => {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "users/t015-test/courses/parent-course"), validCourse);
  });

  const db = testEnv.authenticatedContext("t015-test").firestore();
  await assertSucceeds(setDoc(doc(db, "users/t015-test/courseItems/item-with-parent"), {
    courseId: "parent-course",
    title: "模擬作業",
    type: "assignment",
    dueDate: "2026-12-20",
    completed: false,
    notes: "有效父課程案例",
    createdAt: "2026-12-15T00:00:00.000Z",
    updatedAt: "2026-12-15T00:00:00.000Z",
  }));
});
