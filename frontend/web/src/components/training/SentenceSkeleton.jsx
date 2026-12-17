import "./sentence-skeleton.css";

export default function SentenceSkeleton() {
    return <div className="gl-sentence-skeleton" role="status" aria-label="Loading the next sentence">
        <div className="gl-sentence-skeleton-lines" aria-hidden="true">
            <span />
            <span />
        </div>
    </div>;
}
