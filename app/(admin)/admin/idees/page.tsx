import {IdeaSpace} from '@/components/ideas/space'
export default function Page({searchParams}:{searchParams:{page?:string}}){
  return <IdeaSpace admin page={searchParams.page}/>
}
