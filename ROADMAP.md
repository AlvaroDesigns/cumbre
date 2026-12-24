# Cumbre · Próximas fases

La primera fase incluye acceso privado para un atleta, Garmin Personal API, resumen, calendario, listado y detalle de actividades, perfil, integraciones y despliegue. El dock muestra las secciones operativas. Las tablas de las siguientes fases son una base para migraciones futuras.

## Fase 2 · Análisis deportivo

- Importar FIT desde el recurso oficial, validar unidades, almacenar vueltas y series comprimidas y probar la correspondencia con los resúmenes.
- Ciclismo con FTP histórico, potencia relativa, cadencia, zonas, curva de esfuerzos, TSS, IF y comparación de disciplinas.
- Running con ritmos, zancada, registros, umbral, VO₂ máx. y predicciones.
- Fuerza con ejercicios, series, volumen, 1RM y mapa muscular SVG frontal y posterior.
- Servicios de CTL, ATL, TSB, monotonía e intensidad con fórmulas, procedencia y pruebas independientes. Añadir pantallas y API de rendimiento.

## Fase 3 · Salud y planificación

- Importar sueño, HRV, pulso en reposo, estrés, Body Battery y peso desde los recursos oficiales. Comprobar qué campos están realmente disponibles para el atleta. No inferir Training Readiness.
- Gestión de objetivos y competiciones, objetivo editable de media maratón de 1 h 25 min, línea temporal, resultados y bloques anuales.
- Completar los indicadores de recuperación y de progreso del resumen con esas fuentes.

## Fase 4 · Entrenador

La estructura de modules/ai está reservada. Mantener el envío de datos desactivado hasta contar con configuración, consentimiento explícito y controles de privacidad. Añadir análisis, recomendaciones y conversación sobre los datos seleccionados.
