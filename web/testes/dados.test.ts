import assert from 'node:assert/strict'
import { test } from 'node:test'
import { comparar, PALCO, resumo, velas } from '../src/dados.ts'

const ponto = (data: string, fechamento: number, extra = {}) => ({
  data, abertura: fechamento, fechamento, maxima: fechamento, minima: fechamento, volume: 0, ...extra,
})

test('velas ocupam a altura do palco e ficam dentro da largura', () => {
  const v = velas([
    ponto('2026-12-01', 12, { abertura: 10, maxima: 13, minima: 9, volume: 50 }),
    ponto('2026-12-02', 8, { abertura: 12, maxima: 12, minima: 7, volume: 100 }),
  ])
  assert.equal(v[1].pavioBase, PALCO.chao)
  assert.equal(v[0].pavioBase + v[0].pavioAltura, PALCO.chao + PALCO.altura)
  assert.deepEqual(v.map((i) => i.sobe), [true, false])
  assert.equal(v[1].volumeAltura, PALCO.volume)
  assert.ok(v.every((i) => Math.abs(i.x) < PALCO.largura / 2))
})

test('dia sem máxima e mínima não derruba a escala para zero', () => {
  const v = velas([ponto('2026-12-01', 100, { maxima: 0, minima: 0 }), ponto('2026-12-02', 110)])
  assert.equal(v[0].pavioBase, PALCO.chao)
  assert.ok(v[0].corpoAltura > 0)
})

test('resumo do período usa os fechamentos', () => {
  assert.deepEqual(resumo([ponto('2026-12-01', 10), ponto('2026-12-02', 12), ponto('2026-12-03', 11)]),
    { maxima: 12, minima: 10, variacao: 10 })
  assert.equal(resumo([]), null)
})

test('comparação começa na primeira data comum e repete o fechamento no fim de semana', () => {
  const r = comparar([
    { codigo: 'BTC', historico: [ponto('2026-12-04', 50), ponto('2026-12-05', 100), ponto('2026-12-06', 110), ponto('2026-12-07', 120)] },
    { codigo: 'PETR4', historico: [ponto('2026-12-05', 20), ponto('2026-12-07', 22)] },
  ])
  assert.deepEqual(r.datas, ['2026-12-05', '2026-12-06', '2026-12-07'])
  assert.deepEqual(r.series[0].valores.map(Math.round), [0, 10, 20])
  assert.deepEqual(r.series[1].valores.map(Math.round), [0, 0, 10])
})
