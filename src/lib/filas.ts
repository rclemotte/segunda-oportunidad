/**
 * Cuántas prendas trae cada carrusel de la portada (repartidas en dos hileras) antes de la tarjeta "Ver más".
 * Va en un archivo aparte, sin 'use client': si se exporta desde un componente de cliente, la portada
 * (componente de servidor) recibe una referencia en vez del número y las filas quedan vacías
 * (así se perdió "Para vos" en el PR 100).
 */
export const PRENDAS_POR_FILA = 20;
