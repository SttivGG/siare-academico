function stage(title, rule, rows) {
  return { title, rule, questions: rows.map(([prompt, options, answer, explanation]) => ({ prompt, options, answer, explanation })) };
}

export const subjects = [
  { id:'mates', name:'Matemáticas', place:'Isla de los Números', icon:'calculator', color:'purple', stages:[
    stage('El puente de las sumas', 'Suma hacia delante y resta hacia atrás. Elige el número que completa cada reto.', [
      ['Chispa recoge 8 tuercas y encuentra 5 más. ¿Cuántas tiene?', ['11','12','13','14'], 2, 'Cuenta cinco pasos a partir de 8 y llegas a 13.'],
      ['En una caja hay 16 cables. Usas 7. ¿Cuántos quedan?', ['7','8','9','10'], 2, '16 − 7 = 9. Puedes comprobarlo sumando 9 + 7.'],
      ['¿Qué número falta en 12 + □ = 20?', ['6','7','8','9'], 2, '20 − 12 = 8.'],
      ['¿Cuál es mayor?', ['17','13','9','16'], 0, '17 va después de 16 en la recta numérica.'],
      ['Chispa escribió 9 + 6 = 14. ¿Qué resultado debe poner?', ['13','14','15','16'], 2, '9 + 1 = 10 y quedan 5 por sumar. El total es 15.']]),
    stage('El muelle de las multiplicaciones', 'Agrupa objetos iguales y piensa en sumas repetidas.', [
      ['Hay 4 bolsas con 6 fichas cada una. ¿Cuántas fichas hay?', ['10','18','24','30'], 2, 'Cuatro grupos de seis son 6 + 6 + 6 + 6 = 24.'],
      ['Repartes 28 cristales entre 7 cajas por igual. ¿Cuántos van en cada caja?', ['3','4','6','7'], 1, '28 ÷ 7 = 4. Siete cajas con cuatro suman 28.'],
      ['¿Cuánto es 8 × 5?', ['13','35','40','45'], 2, 'Ocho grupos de cinco suman 40.'],
      ['Cada figura tiene 3 lados. ¿Cuántos lados suman 9 figuras?', ['12','18','27','36'], 2, '9 × 3 = 27.'],
      ['Hay 5 filas de 4 plantas. ¿Qué cálculo anotó mal Chispa?', ['4 + 4 + 4 + 4 + 4 = 20','5 × 4 = 20','20 ÷ 4 = 5','5 + 4 = 20'], 3, 'Cinco más cuatro es nueve. Para contar todas las plantas se multiplica.']]),
    stage('La torre de las fracciones', 'Una fracción representa partes iguales de un entero.', [
      ['Comes 3 de 8 porciones iguales. ¿Qué fracción comiste?', ['8/3','3/8','5/8','3/5'], 1, 'El numerador cuenta las 3 porciones y el denominador indica las 8 partes iguales.'],
      ['¿Cuál equivale a 1/2?', ['1/4','2/4','3/4','2/3'], 1, 'Multiplicar el numerador y el denominador por 2 da 2/4.'],
      ['¿Cuánto es 2/7 + 3/7?', ['5/14','6/7','5/7','1/7'], 2, 'Son partes del mismo tamaño. Suma 2 + 3 y conserva el 7.'],
      ['¿Cuántos lápices son 1/4 de 20?', ['4','5','8','10'], 1, 'Divide 20 en cuatro grupos iguales: 20 ÷ 4 = 5.'],
      ['Chispa dice que 3/4 es menor que 1/4. ¿Qué relación es correcta?', ['3/4 = 1/4','3/4 < 1/4','3/4 > 1/4','No se pueden comparar'], 2, 'Tienen partes del mismo tamaño. Tres partes superan una parte.']])
  ] },
  { id:'lengua', name:'Lenguaje', place:'Bosque de las Palabras', icon:'book', color:'aqua', stages:[
    stage('El sendero de las palabras', 'Busca qué nombra, qué describe o qué acción expresa cada palabra.', [
      ['¿Cuál palabra nombra un animal?', ['Veloz','Caminar','Jirafa','Arriba'], 2, 'Jirafa nombra un animal y es un sustantivo.'],
      ['¿Qué palabra describe el color del cielo?', ['Cielo','Azul','Saltar','Mañana'], 1, 'Azul es el adjetivo que indica el color.'],
      ['En «Chispa canta», ¿cuál es el verbo?', ['Chispa','canta','la','En'], 1, 'Canta expresa lo que hace Chispa.'],
      ['¿Cuál palabra tiene significado contrario a «alto»?', ['Grande','Largo','Bajo','Recto'], 2, 'Bajo es el antónimo de alto.'],
      ['¿Qué palabra no pertenece al grupo mesa, silla, armario y nadar?', ['mesa','silla','armario','nadar'], 3, 'Nadar es una acción. Las otras palabras nombran muebles.']]),
    stage('El río de las oraciones', 'Lee la oración completa antes de elegir un signo o una palabra.', [
      ['¿Cómo se escribe una pregunta?', ['¿Dónde está Chispa?','Dónde está Chispa.','¡Dónde está Chispa!','Dónde está Chispa?'], 0, 'En español una pregunta directa lleva ¿ al inicio y ? al final.'],
      ['¿Cuál es el plural de «luz»?', ['luzs','luzes','luces','luzas'], 2, 'Al formar el plural, luz cambia z por c y agrega -es.'],
      ['En «Los robots juegan», ¿quién realiza la acción?', ['Los robots','Juegan','Los','Nadie'], 0, 'Los robots es el sujeto.'],
      ['¿Qué palabra completa «La niña ___ un libro ayer»?', ['lee','leerá','leyó','leer'], 2, 'Leyó indica una acción terminada en el pasado.'],
      ['¿Qué oración necesita mayúscula al inicio?', ['Hoy llueve.','mañana salimos.','Ana juega.','Chispa lee.'], 1, 'Las oraciones se inician con mayúscula: Mañana salimos.']]),
    stage('La cueva de las historias', 'Lee las pistas del texto y distingue los hechos de las opiniones.', [
      ['«La lluvia apagó la fogata». ¿Cuál fue la causa?', ['La fogata','El humo','La lluvia','La noche'], 2, 'La lluvia provocó que se apagara la fogata.'],
      ['«Chispa abrió el paraguas al sentir gotas». ¿Qué sugiere el texto?', ['Era de noche','Empezó a llover','Hacía viento','Llegó un amigo'], 1, 'Las gotas y el paraguas son pistas de que empezó a llover.'],
      ['¿Cuál oración expresa una opinión?', ['La clase empieza a las ocho','El libro tiene 20 páginas','Las manzanas son las más deliciosas','Hoy es lunes'], 2, 'Ser lo más delicioso depende del gusto de cada persona.'],
      ['¿Cuál es el mejor título para una historia sobre un perro que recupera su pelota?', ['El árbol azul','La pelota perdida','Un día bajo el mar','Recetas con pan'], 1, 'El título menciona el objeto central de la historia.'],
      ['Los pasos son sembrar, regar y esperar. ¿Qué paso puso primero Chispa por error?', ['Sembrar','Regar','Poner la semilla','Hacer el hueco'], 1, 'En la secuencia dada, sembrar va antes de regar.']])
  ] },
  { id:'ciencia', name:'Ciencias', place:'Valle de los Inventos', icon:'flask', color:'orange', stages:[
    stage('El jardín curioso', 'Observa lo que necesitan los seres vivos y cómo cambia el agua.', [
      ['¿Qué necesitan muchas plantas para fabricar su alimento?', ['Piedras','Luz','Plástico','Arena seca'], 1, 'Las plantas usan la luz como fuente de energía para la fotosíntesis.'],
      ['¿En qué estado está un cubo de hielo?', ['Sólido','Líquido','Gaseoso','Ninguno'], 0, 'El hielo conserva su forma porque es sólido.'],
      ['¿Qué órgano bombea la sangre?', ['Pulmón','Estómago','Corazón','Cerebro'], 2, 'El corazón impulsa la sangre por el cuerpo.'],
      ['¿Cuál de estos animales es un mamífero?', ['Rana','Tortuga','Delfín','Salmón'], 2, 'Los delfines respiran aire y sus crías toman leche.'],
      ['¿Cuál de las etiquetas del agua es incorrecta?', ['Hielo · sólido','Vapor · gas','Agua de un vaso · líquido','Vapor · sólido'], 3, 'El vapor de agua está en estado gaseoso.']]),
    stage('El laboratorio del clima', 'Identifica qué cambia durante los procesos de la naturaleza.', [
      ['¿Qué ocurre cuando se derrite el hielo?', ['Sólido a líquido','Gas a sólido','Líquido a gas','Líquido a sólido'], 0, 'Al absorber calor suficiente, el hielo se vuelve agua líquida.'],
      ['¿De dónde viene gran parte de la energía del ciclo del agua?', ['De la Luna','Del Sol','Del suelo','De las nubes'], 1, 'La energía solar favorece la evaporación del agua.'],
      ['¿Cómo se llama el paso de vapor a gotas?', ['Evaporación','Fusión','Condensación','Filtración'], 2, 'La condensación convierte vapor en agua líquida.'],
      ['¿Qué instrumento mide la temperatura?', ['Brújula','Regla','Reloj','Termómetro'], 3, 'Un termómetro indica qué tan caliente o frío está algo.'],
      ['Chispa mide el viento con una regla. ¿Qué necesita para medir su velocidad?', ['Termómetro','Anemómetro','Brújula','Lupa'], 1, 'El anemómetro mide la velocidad del viento.']]),
    stage('La estación de energía', 'Relaciona el movimiento y la electricidad con objetos cotidianos.', [
      ['¿Qué material suele conducir bien la electricidad?', ['Cobre','Vidrio','Madera seca','Goma'], 0, 'El cobre es un metal que permite circular bien la corriente.'],
      ['¿Cuál es una fuente renovable de energía?', ['Carbón','Petróleo','Viento','Gas natural'], 2, 'El viento se renueva con los procesos de la atmósfera.'],
      ['¿Qué fuerza atrae una pelota hacia el suelo?', ['Magnetismo','Gravedad','Sonido','Luz'], 1, 'La gravedad terrestre atrae la pelota hacia la Tierra.'],
      ['¿Qué hace falta para encender una bombilla simple con una pila?', ['Un circuito cerrado','Una pila sin cables','Solo un espejo','Un cable sin conectar'], 0, 'Un camino cerrado permite que circule corriente.'],
      ['¿Qué idea anotó mal Chispa?', ['El enchufe se manipula con ayuda adulta','La goma suele aislar','Un interruptor puede abrir un circuito','La madera seca conduce igual que el cobre'], 3, 'La madera seca suele ser aislante. El cobre es buen conductor.']])
  ] },
  { id:'optima', name:'Optimización', place:'Archipiélago Óptimo', icon:'chart', color:'pink', stages:[
    stage('Taller de modelado', 'Traduce los costos, ganancias y límites a expresiones con variables.', [
      ['Un biombo deja 7 monedas y una mesa 10. Si x cuenta biombos e y mesas, ¿qué maximizas?', ['Z = 7x + 10y','Z = 17xy','Z = 10x + 7y','x + y ≤ 17'], 0, 'Multiplica cada cantidad por su ganancia unitaria y suma.'],
      ['Cada biombo consume 2 tablas y cada mesa 3. Hay 12 tablas. ¿Qué límite corresponde?', ['x + y ≤ 12','2x + 3y ≤ 12','2x + 3y ≥ 12','3x + 2y = 12'], 1, 'El consumo puede ser como máximo 12.'],
      ['Si el pedido exige al menos 4 mesas, ¿qué condición aplica?', ['y ≤ 4','y < 4','y ≥ 4','x ≥ 4'], 2, 'Al menos incluye 4 y valores mayores.'],
      ['Si x = 2 e y = 3, ¿cuánto vale 7x + 10y?', ['27','34','40','44'], 3, '7(2) + 10(3) = 14 + 30.'],
      ['Hay como máximo 8 horas. ¿Cuál restricción contradice ese límite?', ['Horas ≤ 8','Horas ≥ 8','Horas ≥ 0','Horas ≤ 8 y horas ≥ 0'], 1, '≥ 8 fija un mínimo, pero se pide un máximo.']]),
    stage('Mapa cartesiano', 'Comprueba las restricciones y evalúa la ganancia en los vértices.', [
      ['¿En qué punto se cruzan x + y = 6 y x = 2?', ['(2, 6)','(4, 2)','(2, 4)','(0, 6)'], 2, 'Sustituye x = 2 y resuelve 2 + y = 6.'],
      ['¿Qué punto cumple x + y ≤ 4 con x, y ≥ 0?', ['(3, 2)','(−1, 2)','(2, 2)','(3, −1)'], 2, '(2, 2) cumple la no negatividad y suma 4.'],
      ['¿Qué vértice da el mayor 3x + 2y?', ['(0, 0)','(2, 4)','(0, 6)','(2, 0)'], 1, 'Los valores respectivos son 0, 14, 12 y 6.'],
      ['En un polígono factible cerrado y acotado, ¿dónde existe algún óptimo lineal?', ['En algún vértice','Siempre fuera','Siempre en el centro','Solo en el origen'], 0, 'Existe un vértice óptimo. En un empate puede haber todo un segmento óptimo.'],
      ['Para x + y ≤ 5, ¿qué punto se incluyó por error?', ['(2, 2)','(0, 5)','(3, 3)','(1, 3)'], 2, '3 + 3 = 6, que supera el límite.']]),
    stage('Cámara Gauss–Jordan', 'Aplica cada operación a toda la fila, incluido el término independiente.', [
      ['¿Qué operación vuelve 1 el primer valor de [2, 4 | 8]?', ['Multiplicar por 2','Dividir por 2','Restar 2 a todas las celdas','Dividir por 8'], 1, 'Al dividir toda la fila por 2 queda [1, 2 | 4].'],
      ['F₁ = [1, 2 | 4] y F₂ = [3, 7 | 14]. ¿Cómo eliminas el 3 de F₂?', ['F₂ + 3F₁','F₂ − 3F₁','F₁ − 3F₂','F₂ ÷ 3'], 1, '3 − 3(1) = 0. La nueva fila 2 es [0, 1 | 2].'],
      ['¿Qué indica la fila [0, 0 | 5]?', ['x = 5','Una contradicción','Infinitas soluciones','Una fila nula'], 1, 'Equivale a 0 = 5, así que el sistema es incompatible.'],
      ['Si la solución algebraica produce −3 mesas, ¿qué pasa con x ≥ 0?', ['Se cumple','Se vuelve x = 3','Se viola','Se reemplaza por x = 0'], 2, '−3 es menor que 0, por lo que la solución viola la restricción.'],
      ['Al dividir [2, 4 | 10] entre 2, Chispa anotó [1, 2 | 10]. ¿Qué faltó?', ['Cambiar 1 por 2','Cambiar 2 por 4','Cambiar 10 por 5','Intercambiar las filas'], 2, 'También se divide el término independiente.']]),
    stage('Torre Simplex', 'En maximización con Cⱼ − Zⱼ, elige el mayor positivo y después el menor cociente válido.', [
      ['Los costos reducidos son [3, 5, 0, 0]. ¿Qué columna entra?', ['La primera','La segunda','La tercera','La cuarta'], 1, '5 es el mayor costo reducido positivo.'],
      ['Los cocientes válidos son 8/2 y 15/3. ¿Qué fila sale?', ['La primera','La segunda','Las dos','Ninguna'], 0, '8/2 = 4 y 15/3 = 5. El mínimo es 4.'],
      ['Entra x₂ y sale la primera fila [1, 2, 1, 0 | 8]. ¿Cuál es el pivote?', ['1','2','0','8'], 1, 'El pivote está en la intersección de fila 1 y columna x₂.'],
      ['En un tablero factible de maximización, todos los Cⱼ − Zⱼ son ≤ 0. ¿Qué indica?', ['Aún hay mejora positiva','La solución actual es óptima','Hay que dividir por cero','El modelo siempre es infactible'], 1, 'No queda una columna con mejora positiva bajo esta convención.'],
      ['La entrada tiene 0, −2 y 4 con b igual a 8, 6 y 20. ¿Qué cociente es válido?', ['8/0','6/(−2)','20/4','Los tres'], 2, 'La prueba de cocientes solo usa coeficientes estrictamente positivos.']])
  ] }
];

export const slots = { hat:'Sombrero', glasses:'Gafas', bag:'Mochila', shirt:'Camiseta', shoes:'Zapatos', costume:'Traje' };
export const catalog = [
  ['cap','hat','Gorra naranja',40,'🧢'], ['wizard','hat','Sombrero de mago',90,'🪄'], ['crown','hat','Corona dorada',150,'👑'],
  ['round','glasses','Gafas redondas',50,'👓'], ['sunglasses','glasses','Gafas de sol',70,'🕶️'],
  ['backpack','bag','Mochila verde',80,'🎒'], ['rocket','bag','Mochila cohete',120,'🚀'],
  ['yellow','shirt','Camiseta amarilla',40,'👕'], ['purple','shirt','Camiseta morada',40,'👚'],
  ['sneakers','shoes','Tenis rojos',50,'👟'], ['boots','shoes','Botas verdes',60,'🥾'], ['cape','costume','Capa de héroe',140,'🦸']
].map(([id, slot, name, price, icon]) => ({ id, slot, name, price, icon }));

export const facts = [
  'Los pulpos tienen tres corazones.', 'El cero es el único número que no cambia una suma.',
  'Las huellas de un gato no tienen la misma forma que las de un perro.',
  'La Tierra tarda aproximadamente 365 días en dar una vuelta al Sol.',
  'Algunas plantas cierran sus hojas cuando las tocas.', 'La palabra «reconocer» se lee igual de izquierda a derecha que al revés.'
];
