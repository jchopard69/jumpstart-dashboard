import {IdeaSpace} from '@/components/ideas/space'
export default function Page({searchParams}:{searchParams:{page?:string;tenantId?:string;source?:string}}){
  return <IdeaSpace page={searchParams.page} source={searchParams.source} tenantId={searchParams.tenantId}/>
}
