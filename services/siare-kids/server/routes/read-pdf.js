import { PDFParse } from 'pdf-parse';

process.once('message', async (buffer) => {
  const parser = new PDFParse({ data:new Uint8Array(buffer), isEvalSupported:false, useSystemFonts:false });
  let response;
  try {
    const result = await parser.getText({ first:30 });
    const text = result.text.replace(/\u0000/g, '').trim().slice(0, 30000);
    response = text ? { pages:result.total, text } : { error:'El archivo no contiene texto seleccionable en las primeras 30 páginas.' };
  } catch {
    response = { error:'No se pudo leer el PDF. Revisa que se abra y que no tenga contraseña.' };
  } finally {
    await parser.destroy();
  }
  process.send(response);
});
