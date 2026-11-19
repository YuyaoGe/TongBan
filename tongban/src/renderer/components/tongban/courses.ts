/** 童伴：课程活动卡片（scripts/gen_seed_data.py 生成，和“课程资源库”知识库内容一致）。 */
import rawCourses from '@renderer/assets/children/courses.json'

export interface TongbanCourse {
  id: string
  title: string
  age: [number, number]
  domains: string[]
  type: string
  place: string
  minutes: number
  materials: string
  goals: string[]
  steps: string[]
  observe: string[]
  safety: string[]
  easier: string
  harder: string
}

export const TONGBAN_COURSES: readonly TongbanCourse[] = rawCourses as TongbanCourse[]

/** 适合该月龄的活动：月龄落在区间内的排前面，其次是相差 3 个月以内的。 */
export function coursesForAge(months: number): { fit: TongbanCourse[]; near: TongbanCourse[] } {
  const fit = TONGBAN_COURSES.filter((c) => months >= c.age[0] && months <= c.age[1])
  const near = TONGBAN_COURSES.filter(
    (c) => !fit.includes(c) && (Math.abs(months - c.age[0]) <= 3 || Math.abs(months - c.age[1]) <= 3)
  )
  return { fit, near }
}
