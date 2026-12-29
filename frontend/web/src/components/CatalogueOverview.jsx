export default function CatalogueOverview({name, level, sentencesLeft = 0, ariaLabel, levelLabel = "Your level:"}) {
    const pending = sentencesLeft > 0;
    return <p className="grammar-overview" aria-label={ariaLabel}>
        {!pending && level ? <><strong className="grammar-level-label">{levelLabel}</strong><span>{level}</span></>
            : <strong>{name}</strong>}
        {pending && <><span aria-hidden="true">·</span><span>{sentencesLeft} {sentencesLeft === 1 ? "sentence" : "sentences"} left for evaluation</span></>}
    </p>;
}
