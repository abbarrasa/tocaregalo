import { ApplicationError } from '../../application/errors/application-error.ts';

export function errorMessage(error: unknown, invalid = 'Revisa los datos e inténtalo de nuevo.'): string {
  if (!(error instanceof ApplicationError)) return 'No se ha podido completar la operación. Inténtalo de nuevo.';
  if (error.kind === 'network') return 'No se pudo contactar con el servidor. Comprueba tu conexión. Si enviaste una solicitud, puede haberse procesado.';
  if (error.kind === 'invalid') return invalid;
  if (error.kind === 'unauthorized') return 'El correo, teléfono o contraseña no es válido, o la sesión ha caducado.';
  if (error.kind === 'forbidden') return 'No se pudo autorizar la operación. Recarga la página e inténtalo de nuevo.';
  if (error.kind === 'conflict') return 'No se pudo registrar la cuenta con esos datos.';
  if (error.kind === 'rate-limited') return 'Has realizado demasiados intentos. Espera quince minutos antes de volver a intentarlo.';
  if (error.kind === 'too-large') return 'La solicitud es demasiado grande. Revisa el contenido de los campos.';
  return 'El servicio no está disponible en este momento. Inténtalo más tarde.';
}
