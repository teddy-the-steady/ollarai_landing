// CloudFront Function (viewer-request, runtime 2.0): ollarai-landing-locale-redirect
// Maps directory-style URLs to their index.html in S3.
//   /           -> /index.html
//   /ko, /ko/   -> /index.html   (Korean lives at the root)
//   /en, /en/   -> /en/index.html
//   /privacy/   -> /privacy/index.html
// Unknown paths 403 at S3 and fall back to /index.html via the distribution's custom error responses.
//
// A shared conversation's link (/app/?s=<token>) asked for by a messenger's preview crawler is answered by the
// API instead (GET /shared/<token>/preview: the question and its answer as Open Graph tags) - crawlers run no
// JavaScript, so the app page has nothing of the conversation to show them. People always get the app page.
import cf from 'cloudfront';

var API_DOMAIN = 'api-dev.ollarai.com'; // VITE_API_URL
var SHARE_TOKEN = /^[A-Za-z0-9_-]{16,64}$/;
// KakaoTalk's crawler is "kakaotalk-scrap"; its in-app browser (a person) says "KAKAOTALK". LINE's, iMessage's and
// Instagram's crawlers say facebookexternalhit.
var PREVIEW_BOT = /facebookexternalhit|facebookcatalog|meta-externalagent|kakaotalk-scrap|line-poker|twitterbot|slackbot|slack-imgproxy|discordbot|telegrambot|whatsapp\/|linkedinbot|skypeuripreview|redditbot|pinterestbot|embedly|iframely|mastodon|bluesky|yeti|daumoa/i;

function sharedToken(request) {
    var uri = request.uri;
    if (uri !== '/app' && uri !== '/app/' && uri !== '/app/index.html') return null;
    var s = request.querystring.s;
    var agent = request.headers['user-agent'];
    if (!s || !SHARE_TOKEN.test(s.value) || !agent || !PREVIEW_BOT.test(agent.value)) return null;
    return s.value;
}

function handler(event) {
    var request = event.request;
    var uri = request.uri;

    var token = sharedToken(request);
    if (token) {
        request.uri = '/shared/' + token + '/preview';
        request.querystring = {};
        cf.updateRequestOrigin({
            domainName: API_DOMAIN,
            originAccessControlConfig: { enabled: false }, // the S3 origin's signing
            customOriginConfig: { port: 443, protocol: 'https', sslProtocols: ['TLSv1.2'] },
        });
        return request;
    }

    if (uri === '/ko' || uri === '/ko/') { request.uri = '/index.html'; }
    else if (uri.endsWith('/'))          { request.uri = uri + 'index.html'; }
    else if (!uri.includes('.'))         { request.uri = uri + '/index.html'; }

    return request;
}
