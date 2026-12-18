import Link from "next/link";
import { inr } from "@/lib/format";

export default function CourseCard({ course, href, showPrice = true }) {
  const price = course.isFree ? 0 : course.offerPrice || course.listPrice;
  return (
    <Link href={href || `/courses/${course.slug}`} data-testid={`course-card-${course.slug}`}
      className="group bg-white border border-gray-200 rounded-xl overflow-hidden hover:border-brand-border hover:shadow-md transition-[border-color,box-shadow] flex flex-col">
      <div className="aspect-[16/9] bg-gray-100 overflow-hidden">
        {course.thumbnail && <img src={course.thumbnail} alt="" className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300" />}
      </div>
      <div className="p-4 flex flex-col flex-1">
        <div className="flex flex-wrap gap-1.5 mb-2">
          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-brand-light text-brand-ink">{course.board}</span>
          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-700">Class {course.classes?.join(", ")}</span>
          <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-700">{course.subject}</span>
        </div>
        <h3 className="font-semibold leading-snug">{course.title}</h3>
        {course.educatorName && <p className="text-xs text-grey mt-1">by {course.educatorName}</p>}
        {showPrice && (
          <div className="mt-auto pt-4 flex items-baseline gap-2">
            {price === 0 ? <span className="font-heading font-bold text-lg text-emerald-700">Free</span> : <span className="font-heading font-bold text-lg">{inr(price)}</span>}
            {price > 0 && course.listPrice > price && <span className="text-sm text-grey line-through">{inr(course.listPrice)}</span>}
          </div>
        )}
      </div>
    </Link>
  );
}
