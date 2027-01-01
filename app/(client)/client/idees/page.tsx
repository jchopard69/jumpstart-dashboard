import {IdeaSpace} from '@/components/ideas/space'
export default function Page({searchParams}:{searchParams:{page?:string;tenantId?:string;source?:string;inspiration?:string}}){
  return <IdeaSpace inspiration={typeof searchParams.inspiration==="string"?searchParams.inspiration.slice(0,600):""} page={searchParams.page} source={searchParams.source} tenantId={searchParams.tenantId}/>
}
