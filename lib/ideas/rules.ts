export const stages = {received:'Reçue',working:'À l’étude',planned:'Retenue',later:'En attente',done:'Réalisée'}
export type Stage = keyof typeof stages
export const uuid = (id:string) => /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)
export function validMessage(value:string) {
  return typeof value==='string' && value.trim().length>0 && value.length<=1500
}
export function canSubmit(role:string,tenant:string,clients:{id:string;is_demo?:boolean}[]) {
  return ['client_manager','client_user'].includes(role) && uuid(tenant) && clients.some(c=>c.id===tenant && c.is_demo===false)
}
export function validReply(role:string,status:string,reply:string,revision:number) {
  return role==='agency_admin' && Object.prototype.hasOwnProperty.call(stages,status) && status!=='received' &&
    validMessage(reply) && Number.isSafeInteger(revision) && revision>0
}
