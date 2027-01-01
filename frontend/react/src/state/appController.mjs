import {resolveLocale} from '../services/languages.mjs';
import {storage} from '../services/storage.mjs';
import {accountStorageOwner} from '../services/api.mjs';
import {configureLearningSync} from '../services/learningPlatform.mjs';
import * as learning from '../generated/learning.mjs';
import {withMinimumEvaluationDuration} from '../../../resources/animations/minimumEvaluationDuration.mjs';

const SESSION_KEY = 'goodlang_native_practice_v1';
const levelFor = rule => Object.entries(learning.LEVEL_RULES).find(([, rules]) => rules.includes(rule))?.[0] || 'A2';
const emptyPractice = () => ({task: null, answer: '', assessment: null, phase: 'idle', error: '', hintOpen: false, helped: false, answerRevealed: false, limit: null});
export function recordAssessment(task, result, {locale, helped = false, answerRevealed = false, now = Date.now()} = {}) {
    const exercise = {...task.exercise, sentence: task.textToTranslate};
    const recorded = learning.recordTranslationOutcome(exercise, result, {locale, now,
        assisted: answerRevealed, grammarHint: helped && exercise.focus === 'grammar', wordHint: helped && exercise.focus === 'word'});
    const scored = new Map();
    if (recorded.grammar) scored.set(exercise.rule, recorded.grammarResults?.[exercise.rule]?.outcome || result.grammar);
    for (const rule of recorded.otherGrammar || []) scored.set(rule, 'incorrect');
    for (const rule of recorded.usedGrammar || []) scored.set(rule, 'correct');
    for (const [rule, outcome] of scored) if (['correct', 'incorrect'].includes(outcome)) learning.addAnswer(
        [Number(outcome === 'correct')], [rule], levelFor(rule), {practiceId: exercise.id, sentence: task.textToTranslate,
            assisted: helped, variants: recorded.grammarResults?.[rule]?.variants, now});
    return {...result, queuedPhrasalVerb: recorded.queuedPhrasalVerb === true};
}

// Owns requests and draft/result state independently of the visible native screen.
export function createAppController({api, session, persistence, now = Date.now}) {
    const listeners = new Set(), operations = new Set(), preparedOperations = new Set(), preparedTasks = new Map();
    let metadataRequested = new Set(), metadataJob = null;
    let epoch = 0, sessions = {}, context = 'all', syncing = null, generation = null;
    let value = {ready: false, bootError: '', accountRefreshing: false, locale: null, account: null, accountError: '',
        ...emptyPractice(), freeCheckAvailableAt: null, fixedRule: null, fixedWord: null, campaignId: null, words: [], statistics: [], attemptsLeft: 7, vocabularyLevel: 'Still assessing'};
    const isGrammarEvaluation = () => context === 'all' && learning.getOverallAccuracy().attemptsLeft > 0;
    const matchesCalibrationTarget = task => !isGrammarEvaluation()
        || (task?.exercise?.focus === 'grammar' && learning.getCalibrationSettings().rulePool.includes(task.exercise.rule));
    const notify = () => listeners.forEach(listener => listener());
    const patch = next => {value = {...value, ...next}; notify();};
    function refreshLearning() {
        const words = learning.getLocalVocabularyWords(value.locale);
        patch({words, statistics: learning.getAllStatistics(), attemptsLeft: learning.getOverallAccuracy().attemptsLeft || 0,
            vocabularyLevel: learning.buildLocalVocabularySummary(words).vocabularyLevel.value});
    }
    function refreshVocabularyLevels({newVisit = false} = {}) {
        if (!api.vocabularyTranslations || !value.locale) return Promise.resolve();
        if (metadataJob) return metadataJob;
        if (newVisit) metadataRequested = new Set();
        const run = epoch;
        metadataJob = learning.refreshVocabularyMetadata(value.words, {locale: value.locale, requested: metadataRequested,
            isCancelled: () => run !== epoch,
            request: async body => {
                const controller = new AbortController(); operations.add(controller);
                try {
                    const result = await api.vocabularyTranslations(body, {signal: controller.signal});
                    if (run !== epoch) throw Object.assign(Error('Cancelled'), {name:'AbortError'});
                    return result;
                } finally {operations.delete(controller);}
            }, onUpdate: () => {if (run === epoch) refreshLearning();},
        }).catch(() => {}).finally(() => {if (run === epoch) metadataJob = null;});
        return metadataJob;
    }
    function save() {
        sessions[context] = {...sessions[context], ...Object.fromEntries(Object.keys(emptyPractice()).map(key => [key, value[key]]))};
        storage.setItem(SESSION_KEY, JSON.stringify(sessions));
    }
    function setPractice(next) {patch(next); save();}
    function updateQuota(response) {
        if (!Object.hasOwn(response || {}, 'freeChecksRemaining')) return;
        const quota = Object.fromEntries(['freeChecksLimit','freeChecksRemaining','freeCheckAvailableAt'].map(key => [key, response[key]]));
        const account = {...value.account, ...quota};
        storage.setItem('account_info', JSON.stringify(account));
        patch({account, freeCheckAvailableAt: quota.freeCheckAvailableAt || null});
    }
    function requestFailure(error) {
        updateQuota(error.data);
        const limit = error.status === 429 ? error.data || {} : null;
        const seconds = Number(limit?.waitTimeSeconds);
        const availableAt = Number.isFinite(seconds) && seconds > 0 ? now() + seconds * 1000 : null;
        return {error: availableAt ? '' : error.message, limit,
            ...(error.status === 429 && {freeCheckAvailableAt: availableAt})};
    }
    function cancel({keepPrepared = false} = {}) {
        if (value.accountRefreshing) patch({accountRefreshing: false});
        epoch++; metadataRequested = new Set(); metadataJob = null;
        for (const operation of operations) operation.abort();
        operations.clear(); generation = null; syncing = null;
        if (!keepPrepared) {
            for (const operation of preparedOperations) operation.abort();
            preparedOperations.clear(); preparedTasks.clear();
        }
    }
    function restore(nextContext) {
        context = nextContext;
        let saved = sessions[context];
        if (!saved?.task?.exercise?.id) saved = null;
        if (saved && context.startsWith('rule:') && (saved.task.exercise.focus !== 'grammar'
            || saved.task.exercise.rule !== context.slice(5))) saved = null;
        if (saved && isGrammarEvaluation() && saved.task.exercise.focus !== 'grammar') {
            saved = null;
            preparedTasks.delete(context);
        }
        if (!saved) delete sessions[context];
        if (saved) {
            const task = learning.normalizeTrainingTask(saved.task);
            if (task !== saved.task) {
                saved = {...saved, task};
                sessions[context] = saved;
                storage.setItem(SESSION_KEY, JSON.stringify(sessions));
            }
        }
        patch({...emptyPractice(), ...saved, phase: saved ? saved.assessment ? 'feedback' : 'answer' : 'idle', error: '',
            fixedRule: context.startsWith('rule:') ? context.slice(5) : null,
            fixedWord: context.startsWith('word:') ? JSON.parse(context.slice(5)) : null,
            campaignId: context.startsWith('campaign:') ? context.slice(9) : null});
        const next = saved?.nextTask;
        if (isGrammarEvaluation() && (!saved?.assessment || (next && !matchesCalibrationTarget(next.task)))) {
            preparedTasks.delete(context);
            if (saved) delete saved.nextTask;
        }
        if (next?.task?.exercise?.id && next.afterId === saved?.task?.exercise?.id
            && (!isGrammarEvaluation() || (saved.assessment && matchesCalibrationTarget(next.task)))
            && (!value.fixedRule || (next.task.exercise.focus === 'grammar' && next.task.exercise.rule === value.fixedRule))) {
            preparedTasks.set(context, Promise.resolve(next.task));
        }
        if (saved) prepareNext();
    }
    async function refreshAccount() {
        const run = epoch;
        patch({accountRefreshing: true});
        try {
            const account = await api.account();
            if (run !== epoch) return;
            storage.setItem('account_info', JSON.stringify(account));
            patch({account, accountError: ''});
            updateQuota(account);
            if (['paid', 'attention'].includes(account.status) || account.freeChecksRemaining > 0) {
                for (const saved of Object.values(sessions)) {
                    if (saved.limit) saved.error = '';
                    saved.limit = null;
                }
                setPractice({limit: null, freeCheckAvailableAt: null, ...(value.limit && {error: ''})});
            }
            void sync();
        } catch (error) {if (run === epoch) patch({accountError: error.message});}
        finally {if (run === epoch) patch({accountRefreshing: false});}
    }
    async function sync() {
        if (!['paid', 'attention'].includes(value.account?.status)) return;
        if (syncing) return syncing;
        const run = epoch;
        const job = learning.syncWithServer().then(() => {if (run === epoch) refreshLearning();})
            .catch(error => {if (run === epoch) patch({accountError: `Progress is saved on this device. ${error.message}`});})
            .finally(() => {if (syncing === job) syncing = null;});
        syncing = job; return job;
    }
    configureLearningSync(async payload => {
        const run = epoch;
        const controller = new AbortController(); operations.add(controller);
        try {const result = await api.sync(payload, {signal: controller.signal}); return run === epoch ? result : {isSuccess: false};}
        finally {operations.delete(controller);}
    });
    function mergeGuestProgress(snapshot) {
        const read = key => {try {return JSON.parse(snapshot[key]);} catch {return null;}};
        const guestAnswers = read('answers_data');
        if (Array.isArray(guestAnswers)) {
            const all = new Map([...guestAnswers, ...learning.getAnswers()].filter(item => item?.id).map(item => [item.id, item]));
            learning.saveAnswers([...all.values()]);
        }
        const words = read('goodlang_vocabulary_local');
        if (words && !Array.isArray(words)) learning.mergeVocabularyWords(Object.values(words));
        const guestPractice = read('goodlang_translation_practice_v1');
        if (guestPractice?.grammar) {
            const own = learning.readTranslationPractice();
            for (const [rule, skill] of Object.entries(guestPractice.grammar)) {
                if (!Object.hasOwn(learning.RULE_LABELS, rule)) continue;
                const history = new Map([...(skill.history || []), ...(own.grammar[rule]?.history || [])].map(item => [item.id, item]));
                own.grammar[rule] = learning.getGrammarMastery({rule, history: [...history.values()]});
            }
            storage.setItem('goodlang_translation_practice_v1', JSON.stringify(own));
        }
    }
    async function boot() {
        patch({bootError: ''});
        try {
            await api.token();
            const credentials = await session.get();
            await persistence.open(credentials.owner);
            let cachedAccount = null;
            try {cachedAccount = JSON.parse(storage.getItem('account_info'));} catch {}
            if (!cachedAccount && credentials.email) cachedAccount = {email: credentials.email, status: 'free'};
            const locale = resolveLocale(storage.getItem('localization'));
            try {sessions = JSON.parse(storage.getItem(SESSION_KEY)) || {};} catch {sessions = {};}
            patch({ready: true, locale, account: cachedAccount});
            restore('all'); refreshLearning();
            void refreshAccount();
            if (locale && value.phase === 'idle') void load();
        } catch (error) {patch({ready: false, bootError: error.message});}
    }
    async function fetchTask(previous = '', afterExercise = null, background = false) {
        const grammarEvaluation = isGrammarEvaluation();
        const settings = {knownWords: grammarEvaluation ? [] : learning.getLocalVocabularyWords(value.locale),
            phrasalVerbs: grammarEvaluation ? [] : learning.phrasalVerbs,
            locale: value.locale, fixedRule: value.fixedRule || undefined, ruleOnly: Boolean(value.fixedRule), previous,
            excluded: afterExercise && (afterExercise.focus === 'word' || !value.fixedRule) ? [afterExercise] : [],
            ...(grammarEvaluation && learning.getCalibrationSettings())};
        const target = value.fixedWord ? {focus: 'word', rule: null, target: value.fixedWord, reason: 'selected_word', recentSentences: previous ? [previous] : [], seenSentences: []} : learning.chooseTranslationTargets(settings);
        if (!target) throw new Error('You’re up to date. Try practising a specific grammar rule.');
        const controller = new AbortController(), requests = background ? preparedOperations : operations; requests.add(controller);
        try {
            const seed = learning.getSeed();
            return await api.practice({practice: target, rules: target.focus === 'grammar' ? [target.rule] : [],
                level: target.focus === 'grammar' ? levelFor(target.rule) : target.target?.level || (value.attemptsLeft ? 'A2' : learning.inferUserLevel().level) || 'A2', userLocale: value.locale, seed: seed.seed, skip: seed.skip,
                task_type: '0', avoidSentence: previous}, {signal: controller.signal});
        } finally {requests.delete(controller);}
    }
    function show(task) {
        task = learning.normalizeTrainingTask(task);
        if (!task?.exercise?.id || !task.textToTranslate || task.allowed === false) throw new Error('GoodLang could not load an exercise. Please try again.');
        if (task.exercise.focus !== 'campaign') learning.recordTranslationShown({...task.exercise, sentence: task.textToTranslate}, now());
        if (task.skip !== undefined) learning.saveSeed({...learning.getSeed(), skip: task.skip});
        setPractice({...emptyPractice(), task, phase: 'answer'});
        prepareNext();
    }
    async function load({force = false} = {}) {
        if (!value.locale || (!force && value.task)) return;
        if (generation) return generation;
        const run = epoch, runContext = context, previous = value.task?.textToTranslate || '';
        const previousPractice = Object.fromEntries(Object.keys(emptyPractice()).map(key => [key, value[key]]));
        setPractice({...emptyPractice(), phase: 'loading'});
        generation = (async () => {
            await Promise.resolve(); // Set the single-flight handle before a local first task completes.
            try {
                let task;
                if (isGrammarEvaluation() && learning.getAllAnswersCount() === 0 && learning.readTranslationPractice().position === 0) {
                    task = learning.createInitialTranslationTask({locale: value.locale, id: learning.uuidv4(), skip: learning.getSeed().skip});
                }
                const prepared = preparedTasks.get(runContext);
                if (!task && prepared) {
                    try {task = await prepared;} catch (error) {
                        if (error.name === 'AbortError' || run !== epoch) throw error;
                        // A failed background request must not poison Continue.
                    }
                }
                if (run !== epoch) return;
                if (task && !matchesCalibrationTarget(task)) task = null;
                task ||= await fetchTask(previous);
                if (run === epoch) {
                    if (preparedTasks.get(runContext) === prepared) preparedTasks.delete(runContext);
                    if (sessions[runContext]) delete sessions[runContext].nextTask;
                    show(task);
                }
            } catch (error) {
                if (run === epoch && error.name !== 'AbortError') setPractice({...previousPractice, phase: previousPractice.assessment ? 'feedback' : previousPractice.task ? 'answer' : 'error', ...requestFailure(error)});
            } finally {if (run === epoch) generation = null;}
        })();
        return generation;
    }
    function prepareNext() {
        if (preparedTasks.has(context) || !value.task || value.campaignId || value.limit || value.freeCheckAvailableAt > now()) return;
        if (isGrammarEvaluation() && !value.assessment) return;
        const preparedContext = context;
        const afterId = value.task.exercise.id;
        // During calibration this runs only after a result is available.
        const prepared = fetchTask(value.task.textToTranslate, value.task.exercise, true);
        preparedTasks.set(preparedContext, prepared);
        // Observe failures without retrying during Check answer; Continue owns recovery.
        prepared.then(task => {
            if (preparedTasks.get(preparedContext) !== prepared || task?.allowed === false || !task?.exercise?.id
                || sessions[preparedContext]?.task?.exercise?.id !== afterId) return;
            sessions[preparedContext].nextTask = {afterId, task};
            storage.setItem(SESSION_KEY, JSON.stringify(sessions));
        }).catch(() => {});
    }
    async function check() {
        if (value.freeCheckAvailableAt > now()) return;
        if (!value.task || ['checking','loading'].includes(value.phase)) return;
        if (!value.answer.trim()) {setPractice({error: 'Enter your translation before checking.'}); return;}
        if (value.answer.trim().length >= 200) return;
        const run = epoch, task = value.task, answer = value.answer.trim(), helped = value.helped, answerRevealed = value.answerRevealed;
        const calibrating = isGrammarEvaluation();
        setPractice({phase: 'checking', error: ''});
        prepareNext();
        const controller = new AbortController(); operations.add(controller);
        try {
            const response = await withMinimumEvaluationDuration(() => value.campaignId
                ? api.campaign({id: value.campaignId, version: learning.CAMPAIGN_EXERCISE_VERSION, answer}, {signal: controller.signal})
                : api.practice({practice: {...task.exercise, knownVocabulary: learning.buildVocabularyContext(answer,
                    task.textToTranslate, task.exercise.target?.word, value.locale)},
                    rules: task.exercise.focus === 'grammar' ? [task.exercise.rule] : [],
                    translation: answer, textToTranslate: task.textToTranslate, task_type: '0', userLocale: value.locale,
                    ...learning.getSeed()}, {signal: controller.signal}));
            if (run !== epoch) return;
            updateQuota(response);
            if (!response.assessment) throw new Error('The answer check was incomplete. Please try again.');
            const assessment = value.campaignId ? response.assessment : recordAssessment(task, response.assessment, {locale: value.locale, helped, answerRevealed, now: now()});
            setPractice({assessment, answer, phase: 'feedback', error: ''});
            refreshLearning();
            if (calibrating) {
                preparedTasks.delete(context);
                delete sessions[context].nextTask;
                prepareNext();
            }
            void sync();
        } catch (error) {
            if (run === epoch && error.name !== 'AbortError') setPractice({phase: 'answer', ...requestFailure(error)});
        } finally {operations.delete(controller);}
    }
    async function changeContext(next) {
        if (next === context) return;
        save(); cancel({keepPrepared: true}); restore(next);
        if (value.phase === 'idle') await load();
    }
    async function openCampaign(id) {
        const campaign = learning.getCampaignExercise(id);
        if (!campaign) return false;
        save(); cancel({keepPrepared: true}); context = `campaign:${id}`;
        if (!value.locale) {storage.setItem('localization', campaign.locale); patch({locale: campaign.locale});}
        restore(context);
        if (!value.task) show({textToTranslate: campaign.source, hint: campaign.hint, allowed: true,
            exercise: {id: `campaign:${id}`, focus: 'campaign', context: '', examples: campaign.examples}});
        return true;
    }

    return {
        subscribe(listener) {listeners.add(listener); return () => listeners.delete(listener);},
        getSnapshot: () => value,
        boot, check, refreshAccount, refreshLearning, refreshVocabularyLevels, sync,
        setAnswer(answer) {setPractice({answer: answer.slice(0, 199), error: ''});},
        revealHint(open) {setPractice({hintOpen: open, helped: value.helped || open});},
        retry() {setPractice({phase: 'answer', answer: '', assessment: null, error: '', hintOpen: false, helped: value.helped || Boolean(value.assessment?.revealed), answerRevealed: value.answerRevealed || Boolean(value.assessment?.revealed)});},
        retryLoading() {return load({force: true});},
        continue() {
            if (value.phase === 'checking' || value.phase === 'loading') return;
            if (value.freeCheckAvailableAt > now()) {
                setPractice({limit: {waitTimeSeconds: Math.ceil((value.freeCheckAvailableAt-now())/1000)}}); return;
            }
            if (value.campaignId) return changeContext('all');
            return load({force: true});
        },
        reveal() {
            if (value.freeCheckAvailableAt > now()) return;
            const correctAnswer = value.task?.exercise?.examples?.[0];
            if (!correctAnswer || value.phase !== 'answer') return;
            if (!value.campaignId) learning.recordTranslationOutcome({...value.task.exercise, sentence: value.task.textToTranslate},
                {meaning: 'untested', grammar: 'untested', word: 'untested', revealed: true}, {assisted: true, locale: value.locale});
            setPractice({assessment: {revealed: true, correctAnswer, meaning: 'untested'}, phase: 'feedback', helped: true, answerRevealed: true});
            prepareNext();
        },
        practiseRule(rule) {if (Object.hasOwn(learning.RULE_LABELS, rule)) return changeContext(`rule:${rule}`);},
        practiseWord(word) {
            if (!word?.word?.trim()) return;
            const target = {id: word.senseId || word.id || word.word, senseId: word.senseId, word: word.word, meaning: word.definition || word.meaning || '', level: word.level, type: word.type};
            return changeContext(`word:${JSON.stringify(target)}`);
        },
        practiseAll() {return changeContext('all');},
        async setLocale(locale) {
            locale = resolveLocale(locale);
            if (!locale || locale === value.locale) return;
            save(); cancel(); sessions = {}; storage.removeItem(SESSION_KEY); storage.setItem('localization', locale);
            patch({locale}); restore('all'); refreshLearning(); await load();
        },
        openCampaign,
        another() {
            if (value.freeCheckAvailableAt > now()) return;
            if (!value.campaignId) return load({force: true});
            return openCampaign(learning.getNextCampaignExercise(value.campaignId).id);
        },
        async signIn({email, code, termsAccepted, emailChangeStep}) {
            const response = await api.verifyCode({email, code, termsAccepted, emailChangeStep});
            if (response.currentEmailVerified || response.mustAcceptTerms) return response;
            if (!response.token) throw new Error('Sign-in did not return an account. Please try again.');
            const previous = await session.get(), snapshot = storage.snapshot();
            save(); cancel(); patch({accountRefreshing: true, limit: null});
            await storage.flush();
            const owner = accountStorageOwner(response.token, response.isEmailChange ? previous.owner : `account:${email.trim().toLowerCase()}`);
            await session.set({token: response.token, owner, anonymous: false, email: email.trim()});
            await persistence.open(owner, previous.anonymous ? snapshot : null);
            if (previous.anonymous) mergeGuestProgress(snapshot);
            sessions = {}; try {sessions = JSON.parse(storage.getItem(SESSION_KEY)) || {};} catch {}
            let cachedAccount; try {cachedAccount = JSON.parse(storage.getItem('account_info'));} catch {}
            if (cachedAccount?.email?.toLowerCase() !== email.trim().toLowerCase()) cachedAccount = null;
            patch({freeCheckAvailableAt: null, locale: resolveLocale(storage.getItem('localization')) || resolveLocale(value.locale), account: {...cachedAccount, email: email.trim(), status: cachedAccount?.status}});
            restore('all'); setPractice({limit: null, error: '', freeCheckAvailableAt: null}); refreshLearning(); await refreshAccount();
            if (value.locale && value.phase === 'idle') void load();
            return response;
        },
        async signOut() {
            save(); cancel(); await storage.flush(); await session.clear(); await api.token();
            const credentials = await session.get();
            await persistence.open(credentials.owner);
            storage.setItem('localization', value.locale); sessions = {}; patch({account: null, accountError: '', freeCheckAvailableAt: null});
            restore('all'); refreshLearning(); void refreshAccount(); await load();
        },
        clearLimit() {setPractice({limit: null});},
        dispose() {cancel(); listeners.clear();},
    };
}
