import { shift, span, today } from '@cumbre/types'
import type { ImportRow } from '@cumbre/garmin'
import { DateTime } from 'luxon'
import { demo } from './config'
export function examples(from: string, to: string) {
  if (!demo) throw Error()
  const rows: ImportRow[] = []
  const names = {
    cycling: ['Ruta por la sierra', 'Rodaje en carretera', 'Puerto de Navacerrada', 'Ciclismo indoor'],
    running: ['Rodaje suave', 'Series de 1.000 m', 'Carrera continua', 'Tirada larga'],
    strength: ['Fuerza · tren inferior', 'Fuerza funcional'],
    walking: ['Senderismo en la sierra'],
  }
  let seed = 527
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < Math.min(span(from, to), 731); i++) {
    const day = shift(today(), -i)
    if (i > 3 && rand() < 0.22) continue
    const n = rand()
    const sport =
      i === 0
        ? 'cycling'
        : i === 1
          ? 'running'
          : i === 2
            ? 'strength'
            : n < 0.38
              ? 'cycling'
              : n < 0.76
                ? 'running'
                : n < 0.95
                  ? 'strength'
                  : 'walking'
    const speed = { cycling: 7.8, running: 3.45, strength: 0, walking: 1.55 }[sport]
    const seconds = Math.round(
      (sport === 'cycling' ? 3300 : 1350) * (1 + rand() * 2.2) * (0.8 + 0.35 * Math.sin(i / 15)),
    )
    const localTime = i % 2 ? '18:30:00' : '07:45:00'
    rows.push({
      day,
      externalId: day,
      sport,
      subtype: sport,
      title: names[sport][Math.floor(rand() * names[sport].length)],
      start: DateTime.fromISO(day + 'T' + localTime, { zone: 'Europe/Madrid' }).toJSDate(),
      localTime,
      seconds,
      meters: speed ? seconds * speed : null,
      elevation: speed ? Math.round((rand() * seconds) / 10) : null,
      heartRate: Math.round(122 + rand() * 38),
      maxHR: 178,
      speed: speed || null,
      power: sport === 'cycling' ? Math.round(rand() * 70 + 140) : null,
      calories: Math.round(seconds * 0.18),
      load: Math.round(seconds * 0.023),
      tss: sport==='cycling'?Math.round(seconds/55):null,
      insights:{vo2:sport==='running'||sport==='cycling'?54+Math.sin(i/15)*2:null,aerobic:3,anaerobic:1.5,threshold:null,
       zones:[.15,.35,.3,.15,.05].map(f=>seconds*f),splits:sport==='running'?[242,1310,null,null,null]:[],sets:sport==='strength'?7:null,reps:sport==='strength'?50:null,
       exercises:sport==='strength'?['SQUAT','BENCH_PRESS'].map((category,index)=>({category,sub:'',sets:index?3:4,reps:index?18:32,volume:(index?18:32)*(index?40:65),maxKg:index?40:65})):[]},

    })
  }
  return rows
}
