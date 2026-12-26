import { test } from "node:test";
import assert from "node:assert/strict";
import { parseVoiceBooking, matchStudents, isFullMatch } from "../src/shared/voiceBooking.js";

// Неділя, 20 грудня 2026, 12:00
const NOW = new Date(2026, 11, 20, 12, 0);

test("ім'я, завтра, година словами", () => {
  const r = parseVoiceBooking("Запиши Іру на завтра о десятій", NOW);
  assert.equal(r.dayOffset, 1); assert.equal(r.startMin, 600); assert.deepEqual(r.nameTokens, ["іру"]);
});
test("цифри з хвилинами", () => {
  const r = parseVoiceBooking("запиши Олега на завтра о 14:30", NOW);
  assert.equal(r.startMin, 14 * 60 + 30); assert.deepEqual(r.nameTokens, ["олега"]);
});
test("день тижня і «пів на»", () => {
  const r = parseVoiceBooking("запиши Андрія Коваля в середу о пів на десяту", NOW);
  assert.equal(r.dayOffset, 3); assert.equal(r.startMin, 9 * 60 + 30); assert.deepEqual(r.nameTokens, ["андрія", "коваля"]);
});
test("дата числом і місяцем", () => {
  const r = parseVoiceBooking("запиши Іру на 22 грудня о 9", NOW);
  assert.equal(r.dayOffset, 2); assert.equal(r.startMin, 540);
});
test("вечора", () => {
  const r = parseVoiceBooking("запиши Іру сьогодні о шостій вечора", NOW);
  assert.equal(r.dayOffset, 0); assert.equal(r.startMin, 18 * 60);
});
test("«о другій» при роботі з 9:00 — це 14:00, а «ранку» не чіпаємо", () => {
  assert.equal(parseVoiceBooking("запиши Іру на завтра о другій", NOW, 540).startMin, 14 * 60);
  assert.equal(parseVoiceBooking("запиши Іру на завтра о восьмій ранку", NOW, 540).startMin, 8 * 60);
  assert.equal(parseVoiceBooking("запиши Іру на завтра о десятій", NOW, 540).startMin, 600);
});
test("російською", () => {
  const r = parseVoiceBooking("запиши Иру на послезавтра в 11", NOW);
  assert.equal(r.dayOffset, 2); assert.equal(r.startMin, 660);
});
test("пошук учня за відмінком і двома словами", () => {
  const st = [{ id: "1", name: "Ірина Петренко" }, { id: "2", name: "Іра Коваль" }, { id: "3", name: "Олег Сидоренко" }, { id: "4", name: "Андрій Коваль" }];
  assert.deepEqual(matchStudents(["іру"], st).map(s => s.id), ["2"]);
  assert.deepEqual(matchStudents(["олега"], st).map(s => s.id), ["3"]);
  assert.deepEqual(matchStudents(["андрія", "коваля"], st).map(s => s.id), ["4"]);
  assert.deepEqual(matchStudents(["иру"], st).map(s => s.id), ["2"]);
  assert.deepEqual(matchStudents(["іру"], [...st, { id: "5", name: "Іра Бондар" }]).map(s => s.id), ["2", "5"]);
});

test("«двадцять перша», «чверть на десяту»", () => {
  assert.equal(parseVoiceBooking("Іра завтра о двадцять першій", NOW).startMin, 21 * 60);
  assert.equal(parseVoiceBooking("Іра завтра о двадцятій тридцять", NOW).startMin, 20 * 60 + 30);
  assert.equal(parseVoiceBooking("Іра завтра о чверть на десяту", NOW).startMin, 9 * 60 + 15);
  assert.deepEqual(parseVoiceBooking("Іра завтра о двадцять першій", NOW).nameTokens, ["іра"]);
});
test("числа, якого немає в місяці, — не вгадуємо дату; «21-ше», «31 числа» розуміємо", () => {
  assert.equal(parseVoiceBooking("Іра на 31 квітня о 10", NOW).dayOffset, null);
  assert.equal(parseVoiceBooking("Іра на 31 квітня о 10", NOW).startMin, 600);
  assert.equal(parseVoiceBooking("Іра на 21-ше о 10", NOW).dayOffset, 1);
  assert.equal(parseVoiceBooking("Іра 31 числа о 10", NOW).dayOffset, 11);
});
test("без питань — лише коли збіглось кожне слово імені", () => {
  const oleg = { name: "Олег Петренко" };
  assert.equal(isFullMatch(["олега"], oleg), true); assert.equal(isFullMatch(["петренка", "олега"], oleg), true);
  assert.equal(isFullMatch(["олег", "бондаренко"], oleg), false);
  assert.equal(isFullMatch(["марко"], { name: "Марія Кривенко" }), false);
});
