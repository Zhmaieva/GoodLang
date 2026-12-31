import {useEffect, useRef, useState, useSyncExternalStore} from 'react';
import {useNavigate} from 'react-router-dom';
import MobileSheet from './mobile/MobileSheet.jsx';
import {DeviceMobile} from './IonicIcons.jsx';
import {appStoreLinks, mobilePlatform, claimFirstAppDownloadVisit, openAppDownloadPanel, closeAppDownloadPanel, isAppDownloadPanelOpen, subscribeAppDownloadPanel} from '../services/appDownloads.js';
import './app-downloads.css';

function DownloadOptions() {
    const links = appStoreLinks();
    const platform = mobilePlatform(navigator.userAgent, navigator.maxTouchPoints);
    const [qr, setQr] = useState(null);
    useEffect(() => {
        if (!links.ios && !links.android) return;
        let active = true;
        import('qrcode').then(({default: QRCode}) => QRCode.toDataURL(new URL('/download', window.location.origin).href,
            {width: 176, margin: 2, color: {dark: '#1c1c1a', light: '#ffffff'}}))
            .then(value => {if (active) setQr(value);}).catch(() => {});
        return () => {active = false;};
    }, [links.ios, links.android]);
    const stores = platform === 'android' ? ['android', 'ios'] : ['ios', 'android'];
    return <div className="app-download-options">
        <p>Practise wherever you are.</p>
        <div className="app-download-stores">{stores.map(store => {
            const label = store === 'ios' ? 'App Store' : 'Google Play';
            const content = <><strong>{label}</strong><span>{links[store] ? store === 'ios' ? 'For iPhone and iPad' : 'For Android' : 'Coming soon'}</span></>;
            return links[store]
                ? <a key={store} href={links[store]} target="_blank" rel="noopener noreferrer" aria-label={`Download GoodLang from ${label}`}>{content}</a>
                : <button key={store} type="button" disabled aria-label={`${label} — Coming soon`}>{content}</button>;
        })}</div>
        {qr && <div className="app-download-qr"><img src={qr} width="176" height="176" alt="Scan to download GoodLang on your phone" /><p>Scan with your phone</p></div>}
    </div>;
}
export default function GetAppButton() {
    const open = useSyncExternalStore(subscribeAppDownloadPanel, isAppDownloadPanelOpen, () => false);
    const trigger = useRef(null);
    useEffect(() => {
        if (window.__GOODLANG_NATIVE__?.isNativeApp) return;
        // Let language selection and other open dialogs finish before introducing the app.
        const tryOpen = () => {
            if (!trigger.current?.getClientRects().length || document.querySelector('[role="dialog"][aria-modal="true"]')) return;
            observer.disconnect();
            if (claimFirstAppDownloadVisit()) {trigger.current.focus({preventScroll: true}); openAppDownloadPanel();}
        };
        const observer = new MutationObserver(tryOpen);
        observer.observe(document.body, {childList: true, subtree: true});
        window.addEventListener('resize', tryOpen);
        tryOpen();
        return () => {observer.disconnect(); window.removeEventListener('resize', tryOpen);};
    }, []);
    if (window.__GOODLANG_NATIVE__?.isNativeApp) return null;
    return <button type="button" ref={trigger} className="get-app-trigger" title="Get the app" aria-label="Get the app" aria-haspopup="dialog" aria-expanded={open} onClick={openAppDownloadPanel}>
            <DeviceMobile size="control" aria-hidden="true" /><span className="get-app-label">Get the app</span>
        </button>;
}
export function AppDownloadPanel() {
    const open = useSyncExternalStore(subscribeAppDownloadPanel, isAppDownloadPanelOpen, () => false);
    if (window.__GOODLANG_NATIVE__?.isNativeApp) return null;
    return <MobileSheet open={open} title="GoodLang on your phone" className="app-download-sheet" backdropClassName="app-download-backdrop" onClose={closeAppDownloadPanel}><DownloadOptions /></MobileSheet>;
}
export function AppDownloadRoute() {
    const navigate = useNavigate();
    const links = appStoreLinks();
    const platform = mobilePlatform(navigator.userAgent, navigator.maxTouchPoints);
    const destination = platform && links[platform];
    useEffect(() => {if (destination) window.location.replace(destination);}, [destination]);
    return <MobileSheet open title="GoodLang on your phone" className="app-download-sheet" backdropClassName="app-download-backdrop" onClose={() => navigate('/trainer', {replace: true})}><DownloadOptions /></MobileSheet>;
}
