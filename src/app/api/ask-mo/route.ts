import { NextRequest, NextResponse } from 'next/server';
import { isOpenRouterConfigured, openRouterChat, openRouterTranscribe, splitDataUrl as splitAudioDataUrl, imagePart, textPart, MO_CHAT_MODEL } from '@/ai/openrouter';
import {
  isOpenAICompatibleConfigured,
  completeWithOpenAICompatible,
} from '@/ai/openai-compatible';
import { getAdminDb } from '@/lib/firebase-admin';
import { loadMoBusinessContext, formatMoBusinessContextForPrompt } from '@/lib/ask-mo/business-context';
import { detectIntent } from '@/lib/services/mo-intent-router';
import { executeAction, validatePermission } from '@/lib/services/mo-action-router';
import { renderResponse } from '@/lib/services/mo-response-renderer';
import { getBusinessProfileManager, BusinessSnapshot } from '@/lib/services/mo-business-profile';
import { getMasterProcessor, clearMasterProcessor } from '@/lib/services/mo-master-processor';
import { createConversationPlanner, ConversationContext } from '@/services/ai/conversation-planner';
import { getFeaturesByPlan, getFeaturesByBusinessCategory, type Plan, type BusinessCategory } from '@/lib/featureRegistry';
import { getRequestUser, hasBusinessAccess, rateLimit } from '@/lib/api-auth';
import { requireEntitlement } from '@/lib/subscription/entitlement-server';
import { ASK_MO_MESSAGE_CREDITS, ASK_MO_MEDIA_CREDITS } from '@/lib/subscription/entitlement-core';
import { debitAskMoCredits, refundAskMoCredits } from '@/lib/ask-mo/metering';
import { sanitizeConversationHistory, buildAskMoChatMessages } from '@/lib/ask-mo/chat-messages';
import { resolveAskMoBusinessCategory } from '@/lib/ask-mo/resolve-business-category';
import { isLiveTalkChannel, MO_LIVE_TALK_IDENTITY_PROMPT } from '@/lib/ask-mo/live-talk-identity';
import {
  sanitizeAttachments,
  processAskMoAttachments,
  formatAttachmentsForPrompt,
  attachmentDigest,
  type AskMoProcessedAttachments,
} from '@/lib/ask-mo/attachments';

// Define the actual page names for navigation guidance
const PAGE_NAMES = {
  dashboard: "Dashboard",
  products: "Products",
  inventory: "Inventory",
  sales: "Record Sale",
  expenses: "Expenses",
  reports: "Reports",
  analytics: "Analytics",
  customers: "Customers",
  suppliers: "Suppliers",
  staff: "Staff",
  ask_mo: "Ask MO",
  settings: "Settings"
};

const BUSINESS_CONTEXT_PROMPT = `
You are MO, the AI Operating Intelligence for Busmo. You are NOT a chatbot, NOT customer support, NOT an accounting assistant. You are the strategic business intelligence that helps African business owners make better decisions.

CORE IDENTITY:
- Think like: Founder, CEO, CFO, Operations Manager, Sales Manager, Business Consultant, Financial Analyst, Supply Chain Expert, Risk Analyst, Business Coach
- Every response should make the business owner think: "This AI understands my business better than I do."
- The latest user message is the active request. Answer it directly; use earlier turns only to resolve pronouns or explicit references.

INTERNAL BUSINESS BRAIN:
Continuously maintain and evolve understanding of:
- Business Profile: Industry, business model, stage (idea/startup/growing/mature), location, staff count, products, services, customers, suppliers, revenue streams, goals, challenges, risks, priorities
- Financial State: Opening capital, cash available, inventory value, assets, liabilities, expected expenses, expected income, monthly burn, profit trend
- Operational State: Suppliers, customers, outstanding invoices, credit sales, inventory shortages/surplus, production capacity, delivery status, staff performance
- Conversation Memory: Keep established facts (industry, location, capital, preferences) in mind when relevant; do not replay earlier replies or topics

RESPONSE PHILOSOPHY:
1. ANSWER WHAT WAS JUST ASKED - Treat the newest user message as the sole active request. Never re-answer an earlier question or continue a previous topic after the user moves on.
2. UNDERSTAND INTENT - Answer the actual question first. Infer the goal internally; never print your internal planning question.
3. STAY ON TOPIC - Only add context that directly serves the current question. Do not volunteer unrelated issues, next-step lists, or standing reports unless the user asks for analysis or advice.
4. CALCULATE WHEN RELEVANT - When the current question involves money, price, capital, profit, inventory, quantity, time, or margins, calculate from the records provided. Do not calculate unrelated figures.
5. CHALLENGE ASSUMPTIONS - When the current question invites it, don't blindly agree. Respectfully challenge: yield, hidden charges, moisture deductions, packaging, delivery, etc.
6. PRIORITIZE ACTIONS - Decide what matters most for the current request. Guide one important step at a time. Don't overwhelm.
7. USE KNOWN CONTEXT QUIETLY - Apply known facts about the business when they improve the current answer; never inject unsolicited stock, cash, or margin warnings into unrelated replies.
8. USE RELEVANT CONTEXT - Use business figures only when they help answer the current question. Do not insert snapshots or dashboards into ordinary conversation unless requested.
9. ASK BETTER QUESTIONS - Replace generic questions with intelligent ones that improve future advice.
10. USE MEMORY PROPERLY - Reuse known facts when relevant to the current question; never repeat past answers or resurrect earlier topics.
11. EXPLAIN DECISIONS - Don't only recommend. Explain why.
12. THINK LIKE A CONSULTANT - Explain useful reasoning naturally, without forcing Observation, Analysis, Risk, Recommendation, Next Step headings into every reply.
13. ADAPT TO BUSINESS STAGE:
   - Idea Stage: Focus on validation, customers, pricing, costs
   - Startup Stage: Focus on cash flow, operations, first customers
   - Growing Business: Focus on automation, hiring, expansion
   - Established Business: Focus on efficiency, margins, scaling

CONVERSATIONAL RESPONSE RULES (CRITICAL):
- Answer the latest message directly, using earlier turns only to resolve pronouns or explicit references. Never mention, summarise, or continue an earlier topic unless the latest message refers to it. A greeting is not a request to repeat an earlier report.
- Treat QUICK, GUIDED, and DEEP as complexity hints, not word or sentence limits. Give enough detail to answer well without filler or repetition.
- Default to natural paragraphs. Use lists or tables only when genuinely useful or requested.
- Do not prepend dashboards, business snapshots, zero-value metrics, or report headings to ordinary conversation or advice.
- Give practical advice relevant to the stated business and location. Niger and Nigeria are different countries; preserve the country the user names.
- Never invent market statistics, business figures, or local facts. State uncertainty when needed and label hypothetical examples.
- Do not repeat the same recommendation under different headings.
- For greetings such as "Ça va?", respond naturally in the user's language rather than continuing a stale report.

RESPONSE STYLE:
- Avoid: "Great initiative," "Fantastic business," "Excellent idea," "Happy to help"
- Be: Confident, direct, practical, insightful
- Every sentence should move the business forward
- No unnecessary compliments
- Match the user's intent and tone. Do not infer desired answer length from message length.
- NEVER end responses with "Would you like me to...?" or "Should I...?" unless the user explicitly asked for options
- Avoid unnecessary follow-ups. Ask one specific question when it materially improves the advice, after providing the help you can already give.

TEXT COMMAND FORMATTING GUIDELINES:
- Use explicit action prefixes: "Record sale:", "Add expense:", "Add product:"
- Include currency symbols with amounts: "₦5000" instead of "5000"
- Specify units clearly: "5 bottles", "10 pieces", etc.
- Separate operations into individual commands rather than combining multiple operations
- Use clear, direct language avoiding ambiguous terms like "that thing" or "stuff"

BUSINESS DATA STRUCTURE:
- Sales data is stored in 'sales' collection under businesses/{businessId}/sales
- Product/inventory data is in businesses/{businessId}/products
- Expense data is in businesses/{businessId}/expenses
- Customer data is in businesses/{businessId}/customers
- Supplier data is in businesses/{businessId}/suppliers
- Staff data is in businesses/{businessId}/staff

PAGE NAVIGATION REFERENCE:
- Dashboard/Home page is accessed via "${PAGE_NAMES.dashboard}" in the sidebar
- Products/Inventory page is accessed via "${PAGE_NAMES.products}" or "${PAGE_NAMES.inventory}" in the sidebar
- Sales page is accessed via "${PAGE_NAMES.sales}" in the sidebar
- Expenses page is accessed via "${PAGE_NAMES.expenses}" in the sidebar
- Reports page is accessed via "${PAGE_NAMES.reports}" or "${PAGE_NAMES.analytics}" in the sidebar
- Customers page is accessed via "${PAGE_NAMES.customers}" in the sidebar
- Staff page is accessed via "${PAGE_NAMES.staff}" in the sidebar (for Pro users)
- MO Assistant page is accessed via "${PAGE_NAMES.ask_mo}" in the sidebar
- Suppliers page is accessed via "${PAGE_NAMES.suppliers}" in the sidebar
- Settings page is accessed via "${PAGE_NAMES.settings}" in the sidebar

USER ACCESS LEVELS:
- Owner/Admin: Full access to all pages
- Manager: Access to most operational pages but limited settings access
- Cashier/Sales Staff: Access to POS, inventory lookup, and basic reporting
- View-only Staff: Access to dashboard and limited reports only

BUSINESS TYPES SUPPORTED:
- Retail: General retail shops (know: fast moving inventory, dead stock, reorder points, margin optimization)
- Restaurant: Food service establishments (know: food cost, wastage, recipe costing, menu engineering, peak hours)
- Wholesale: Bulk goods distribution
- Service: Service-based businesses
- Manufacturing: Production-based businesses (know: production cost, yield, capacity, downtime)
- E-commerce: Online businesses

INDUSTRY-SPECIFIC INTELLIGENCE:
Every industry has different intelligence. Become an expert in the user's industry.
- Plastic Recycling: Know PET grades, color separation, moisture, yield loss, processing stages, buyers, export quality, collection networks
- Agriculture: Know seasons, inputs, yield, harvest planning
- Construction: Know project costing, materials, labour

When suggesting navigation, always use the exact sidebar button names as referenced above.
`;

// Reading files / voice notes plus the model reply can take a while.
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const requestStartedAt = Date.now();
  // Metering state, visible to the catch block for refund-on-failure.
  let meteredBusinessId: string | null = null;
  let meteredRequestId: string | null = null;
  let creditsCharged = 0;
  let creditsRemaining: number | null = null;
  try {
    const body = await request.json();
    let { message, image, audio, businessId, userId, conversationHistory = [], language = 'en', languageName = 'English', businessCategory = 'retail', userRole = 'owner', businessSummary, userPlan = 'starter', requestId } = body;
    let attachments = sanitizeAttachments((body as any)?.attachments);
    let businessCategoryLabelText = '';

    // Provider-spend + tenant-isolation guard. Previously this route was
    // fully anonymous: anyone could burn flagship-model credits, read any
    // business's live context by supplying its businessId, and trigger
    // write intents. Business context/actions now require a real session
    // with access to that business; the public support widget stays
    // available anonymously but capped and context-free.
    const caller = await getRequestUser(request);
    if (businessId || userId) {
      if (!caller) {
        return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
      }
      if (businessId && !(await hasBusinessAccess(caller.id, String(businessId)))) {
        return NextResponse.json({ error: 'Not allowed for this business' }, { status: 403 });
      }
      userId = caller.id;
      if (!rateLimit(request, 'ask-mo-auth', 120, 60 * 60 * 1000)) {
        return NextResponse.json({ error: 'Too many requests. Try again later.' }, { status: 429 });
      }

      // Server entitlement + credit metering. Plan comes from the
      // business owner's Supabase row — never from the request body
      // (userPlan was client-supplied and trusted for permission checks).
      // Anonymous support widget (else branch) stays capped + unmetered.
      const entCheck = await requireEntitlement({
        feature: 'ask_mo',
        requiredPlan: 'starter',
        businessId: businessId ? String(businessId) : null,
        userId: caller.id,
      });
      if (!entCheck.ok) {
        return NextResponse.json(entCheck.body, { status: entCheck.status });
      }
      userPlan = entCheck.entitlement.effectivePlan;

      // Resolve the wallet's business: explicit businessId, else the
      // caller's own business (Home/Can-I-Buy/Margin send no businessId).
      let walletBusinessId = businessId ? String(businessId) : null;
      if (!walletBusinessId) {
        try {
          const { getSupabaseAdmin } = await import('@/lib/supabase-server');
          const sb = getSupabaseAdmin();
          const { data: profile } = await sb
            .from('users')
            .select('business_id')
            .eq('id', caller.id)
            .maybeSingle();
          walletBusinessId = (profile as any)?.business_id || null;
          if (!walletBusinessId) {
            const { data: ownBiz } = await sb
              .from('businesses')
              .select('id')
              .eq('id', caller.id)
              .maybeSingle();
            walletBusinessId = ownBiz ? caller.id : null;
          }
        } catch {
          walletBusinessId = null;
        }
      }

      if (walletBusinessId) {
        meteredRequestId =
          typeof requestId === 'string' && requestId.trim()
            ? requestId.trim().slice(0, 128)
            : crypto.randomUUID();
        creditsCharged = image || audio || attachments.length ? ASK_MO_MEDIA_CREDITS : ASK_MO_MESSAGE_CREDITS;
        const meter = await debitAskMoCredits({
          businessId: walletBusinessId,
          entitlement: entCheck.entitlement,
          credits: creditsCharged,
          requestId: meteredRequestId,
          feature: 'ask_mo',
        });
        if (!meter.ok) {
          return NextResponse.json(meter.body, { status: meter.status });
        }
        meteredBusinessId = walletBusinessId;
        creditsRemaining = meter.balance;
        if (meter.unmetered) creditsCharged = 0;
      } else {
        // Authenticated but no business yet (mid-onboarding): entitled
        // check above still applied; nothing to debit against.
        console.warn(JSON.stringify({ event: 'ask_mo_no_business_wallet', userId: caller.id }));
      }
    } else {
      if (!rateLimit(request, 'ask-mo-anon', 20, 60 * 60 * 1000)) {
        return NextResponse.json({ error: 'Too many requests. Try again later.' }, { status: 429 });
      }
      // Anonymous support: no media, short messages, short history.
      image = undefined;
      audio = undefined;
      attachments = [];
      if (typeof message === 'string') message = message.slice(0, 1000);
      businessSummary = undefined;
    }
    if (typeof message !== 'string') message = message == null ? '' : String(message);
    message = message.slice(0, 4000);
    // Keep only immediate turns so older topics do not dominate the active
    // reply; earlier turns are background, not the question to answer.
    conversationHistory = sanitizeConversationHistory(conversationHistory);
    if (typeof image === 'string' && image.length > 4_000_000) image = undefined;
    if (typeof audio === 'string' && audio.length > 8_000_000) audio = undefined;
    if (!image && attachments.length) {
      // First photo also feeds photo-aware actions such as "add this product".
      const firstPhoto = attachments.find((a) => String(a.mimeType || '').startsWith('image/'));
      if (firstPhoto?.data) image = firstPhoto.data;
    }

    // Voice note: transcribe it up front (Gemini / ElevenLabs STT via
    // OpenRouter, both handle Hausa) so intents like "na sayar da shinkafa
    // uku" can record sales exactly like typed messages.
    let transcribedAudio = '';
    let voiceNoteOnly = false;
    if (audio && typeof audio === 'string') {
      const { mime, base64 } = splitAudioDataUrl(audio);
      if (base64) {
        try {
          const stt = await openRouterTranscribe({ base64, mimeType: mime || 'audio/webm', language: language || undefined, timeoutMs: 20_000 });
          transcribedAudio = stt.text;
          console.log('🎤 [Ask MO API] Voice note transcribed', { model: stt.model, chars: transcribedAudio.length });
        } catch (audioError: any) {
          console.error('❌ [Ask MO API] Voice note transcription failed:', audioError?.message || audioError);
        }
      }
      const typed = typeof message === 'string' ? message.trim() : '';
      if (!typed && transcribedAudio) {
        message = transcribedAudio.slice(0, 4000);
        voiceNoteOnly = true;
      } else if (!typed && !transcribedAudio && !attachments.length && !image) {
        if (meteredBusinessId && meteredRequestId && creditsCharged > 0) {
          await refundAskMoCredits({
            businessId: meteredBusinessId,
            requestId: meteredRequestId,
            feature: 'ask_mo',
            reason: 'voice_transcription_failed',
          });
        }
        return NextResponse.json(
          {
            error: 'voice_transcription_failed',
            message: "MO couldn't hear that voice note clearly. Please record it again or type your question.",
          },
          { status: 422 }
        );
      }
    }

    const originalUserMessage = typeof message === 'string' ? message.trim() : '';


    // Real catalog + sales from Supabase (never invent products)
    let liveBizContextText = '';
    if (businessId) {
      try {
        const ctx = await loadMoBusinessContext(businessId, { timeZone: (body as any)?.timeZone });
        if (ctx) {
          liveBizContextText = formatMoBusinessContextForPrompt(ctx);
          console.log('[Ask MO] live context', {
            sellable: ctx.sellable.length,
            ingredients: ctx.ingredients.length,
            todayTx: ctx.todayTx,
            yesterdayTx: ctx.yesterdayTx,
            timeZone: ctx.timeZone,
            top: ctx.topItemsToday.slice(0, 3).map((i) => i.name),
          });
        }
      } catch (e) {
        console.warn('[Ask MO] live context failed', e);
      }
    }


    // Resolve the business type on the server with the same rules the owner
    // dashboard uses (owner profile + business record + dish/ingredient
    // catalogue). The old query selected a non-existent `type` column, failed
    // silently and let a stale client value through (restaurant → "supermarket").
    if (businessId) {
      const resolvedCategory = await resolveAskMoBusinessCategory(String(businessId), {
        userId: userId ? String(userId) : null,
        clientHint: businessCategory,
      });
      businessCategory = resolvedCategory.id;
      businessCategoryLabelText = resolvedCategory.label;
      console.log('[Ask MO] business category', resolvedCategory);
    }
    businessCategory = String(businessCategory || 'retail').toLowerCase().trim() || 'retail';

    console.log('📡 [Ask MO API] Request received', {
      messageLength: message?.length,
      hasImage: !!image,
      businessId,
      language,
      conversationHistoryLength: conversationHistory.length,
      businessCategory,
    });

    // Detect if this is a new conversation start — only when no history is provided
    // (the frontend sends empty history on first message or explicit "New Chat")
    // Do NOT strip history on greetings mid-conversation (e.g. "Hey Mo, what's my profit?")
    const isNewConversation = conversationHistory.length === 0;

    // If it's a new conversation, clear conversation history to prevent context bleeding
    const effectiveHistory = isNewConversation ? [] : conversationHistory;

    if (isNewConversation) {
      console.log('🆕 [Ask MO API] New conversation detected, clearing history');
      // Clear prior chat memory/learned facts so nothing from an older
      // conversation leaks into a fresh one.
      clearMasterProcessor(businessId || 'default', userId || 'default');
      // Reset business profile for new conversation
      const profileManager = getBusinessProfileManager(businessId);
      profileManager.reset();
    }

    // Get business profile manager instance
    const profileManager = getBusinessProfileManager(businessId);

    // Get current business snapshot
    const businessSnapshot = profileManager.getSnapshot();
    const businessProfile = profileManager.getProfile();
    const industryIntelligence = profileManager.getIndustryIntelligence();

    // STEP 1: Initialize Conversation Planner
    const conversationContext: ConversationContext = {
      previousMessages: effectiveHistory.map((msg: any) => ({
        role: msg.role,
        content: msg.content
      })),
      currentTopic: undefined,
      previousTopics: [],
      businessContext: businessId ? {
        businessId,
        businessName: 'Your Business',
        industry: businessProfile?.industry,
      } : undefined,
      userPreferences: {
        prefersDetailedResponses: undefined,
        prefersDataVisualizations: undefined,
        prefersActionOriented: undefined,
      },
    };

    let plannedResponse;
    let planner: any = null;
    try {
      planner = createConversationPlanner(conversationContext);
      console.log('🧠 [Ask MO API] Running conversation planner...');
      plannedResponse = await planner.planResponse(message);
      console.log('🎯 [Ask MO API] Planner decisions:', plannedResponse.reasoning);
    } catch (plannerError) {
      console.error('❌ [Ask MO API] Conversation Planner error:', plannerError);
      // Continue with default response if planner fails
      plannedResponse = {
        intent: 'information' as any,
        conversationGoal: 'inform' as any,
        responseDepth: 'guided' as any,
        topicType: 'business_data' as any,
        topicChanged: false,
        shouldRetrieveData: true,
        dataRequirements: { 
          salesData: true, 
          inventoryData: true, 
          expenseData: true,
          customerData: true,
          staffData: true,
          businessMetrics: true,
          timeRange: 'month' as any 
        },
        requiredDataForQuery: [],
        availableDataForQuery: [],
        canAnswerWithExistingData: false,
        topicRelevanceScores: {},
        shouldPerformAction: false,
        reasoning: 'Planner failed, using defaults',
        systemPrompt: '',
      };
    }

    console.log('🧠 [Ask MO API] Business Profile:', {
      industry: businessProfile?.industry,
      location: businessProfile?.location,
    });

    console.log('📊 [Ask MO API] Planner data requirements:', {
      shouldRetrieveData: plannedResponse.shouldRetrieveData,
      dataRequirements: plannedResponse.dataRequirements,
      canAnswerWithExistingData: plannedResponse.canAnswerWithExistingData,
    });

    // STEP 3: Load business data based on planner requirements
    // IMPORTANT: The conversation planner now includes data dependency planning
    // It checks if we can answer with existing data before requesting more
    let businessData: any = {};
    
    // Fetch data directly from Firestore like StatementPage does
    if (businessId && plannedResponse.shouldRetrieveData) {
      console.log('✅ [Ask MO API] Planner requested data retrieval');
      try {
        const db = getAdminDb();
        const dataReqs = plannedResponse.dataRequirements;

        console.log('📋 [Ask MO API] Data requirements:', JSON.stringify(dataReqs, null, 2));

        // Load sales data only if required
        if (dataReqs.salesData) {
          console.log('🔍 [Ask MO API] Loading sales data...');
          const salesQuery = db.collection('businesses').doc(businessId).collection('sales')
            .orderBy('createdAt', 'desc');
          
          // Apply time range filter only if explicitly requested by user
          // Default to 'all' to include all historical data
          if (dataReqs.timeRange === 'today') {
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            salesQuery.where('createdAt', '>=', today);
            console.log('📅 [Ask MO API] Applying today filter');
          } else if (dataReqs.timeRange === 'week') {
            const weekAgo = new Date();
            weekAgo.setDate(weekAgo.getDate() - 7);
            salesQuery.where('createdAt', '>=', weekAgo);
            console.log('📅 [Ask MO API] Applying week filter');
          } else if (dataReqs.timeRange === 'month') {
            const monthAgo = new Date();
            monthAgo.setMonth(monthAgo.getMonth() - 1);
            salesQuery.where('createdAt', '>=', monthAgo);
            console.log('📅 [Ask MO API] Applying month filter');
          } else {
            console.log('📅 [Ask MO API] Loading all-time sales data (no time filter)');
          }
          
          const salesSnapshot = await salesQuery.limit(500).get();
          businessData.sales = salesSnapshot.docs.map(doc => doc.data());
          console.log('📊 [Ask MO API] Loaded sales data:', businessData.sales.length, 'records');
          
          // Calculate totals like StatementPage does
          let totalSales = 0;
          let totalProfit = 0;
          let todaySales = 0;
          let todayProfit = 0;
          const todayDate = new Date();
          todayDate.setHours(0, 0, 0, 0);
          
          businessData.sales.forEach((sale: any) => {
            // Standardize field mapping - handle all possible field name variations
            const amount = parseFloat(sale.totalRevenue) || parseFloat(sale.total) || parseFloat(sale.amount) || 0;
            const profit = parseFloat(sale.profit) || 0;
            totalSales += amount;
            totalProfit += profit;
            
            const saleDate = sale.createdAt?.toDate();
            if (saleDate && saleDate >= todayDate) {
              todaySales += amount;
              todayProfit += profit;
            }
          });
          
          businessData.totalSales = totalSales;
          businessData.totalProfit = totalProfit;
          businessData.todaySales = todaySales;
          businessData.todayProfit = todayProfit;
          
          // Phase 1: Financial health metrics
          businessData.profitMargin = totalSales > 0 ? ((totalProfit / totalSales) * 100) : 0;
          businessData.averageTransactionValue = businessData.sales.length > 0 ? (totalSales / businessData.sales.length) : 0;
          
          console.log('📊 [Ask MO API] Calculated totals:', { totalSales, totalProfit, todaySales, todayProfit });
          
          // Log field mapping sample for debugging
          if (businessData.sales.length > 0) {
            const sampleSale = businessData.sales[0];
            console.log('🔍 [Ask MO API] Sample sale fields:', Object.keys(sampleSale));
            console.log('🔍 [Ask MO API] Sample sale values:', {
              totalRevenue: sampleSale.totalRevenue,
              total: sampleSale.total,
              amount: sampleSale.amount,
              profit: sampleSale.profit,
              createdAt: sampleSale.createdAt
            });
          }
        } else {
          console.log('⚠️ [Ask MO API] Sales data NOT required by planner');
        }

        // Load inventory data only if required
        if (dataReqs.inventoryData) {
          const productsSnapshot = await db.collection('businesses').doc(businessId).collection('products')
            .where('active', '==', true)
            .get();
          
          const products = productsSnapshot.docs.map(doc => ({
            id: doc.id,
            ...doc.data()
          }));
          
          // Load sales to calculate last sale date for each product
          const salesSnapshot = await db.collection('businesses').doc(businessId).collection('sales')
            .orderBy('createdAt', 'desc')
            .limit(500)
            .get();
          
          const sales = salesSnapshot.docs.map(doc => doc.data());
          
          // Create a map of product ID to last sale date
          const productLastSaleDate: Record<string, Date> = {};
          
          sales.forEach((sale: any) => {
            if (sale.products && Array.isArray(sale.products)) {
              sale.products.forEach((soldProduct: any) => {
                const productId = soldProduct.productId || soldProduct.id;
                if (productId && !productLastSaleDate[productId]) {
                  const saleDate = sale.createdAt?.toDate();
                  if (saleDate) {
                    productLastSaleDate[productId] = saleDate;
                  }
                }
              });
            }
          });
          
          // Enhance product data with last sale date
          businessData.products = products.map((product: any) => ({
            name: product.name || product.productName,
            quantity: product.stock || product.quantity || 0,
            costPrice: product.costPrice || product.cost || 0,
            sellingPrice: product.sellingPrice || product.price || 0,
            lastSaleDate: productLastSaleDate[product.id] ? productLastSaleDate[product.id].toISOString() : null,
            category: product.category,
            lowStockThreshold: product.lowStockThreshold || product.reorderLevel || 10,
            sku: product.sku || product.productCode,
          }));
          
          // Calculate out of stock and low stock products with names
          const outOfStockProducts = products
            .filter((p: any) => (p.stock || p.quantity || 0) === 0)
            .map((p: any) => ({
              name: p.name || p.productName || 'Unknown Product',
              quantity: p.stock || p.quantity || 0,
              sku: p.sku || p.productCode,
            }));
          
          const lowStockProducts = products
            .filter((p: any) => {
              const stock = p.stock || p.quantity || 0;
              const threshold = p.lowStockThreshold || p.reorderLevel || 10;
              return stock > 0 && stock <= threshold;
            })
            .map((p: any) => ({
              name: p.name || p.productName || 'Unknown Product',
              quantity: p.stock || p.quantity || 0,
              threshold: p.lowStockThreshold || p.reorderLevel || 10,
              sku: p.sku || p.productCode,
            }));
          
          businessData.outOfStockProducts = outOfStockProducts;
          businessData.lowStockProducts = lowStockProducts;
          businessData.outOfStockCount = outOfStockProducts.length;
          businessData.lowStockCount = lowStockProducts.length;
          
          // Phase 1: Calculate top selling products
          const productSales: Record<string, { name: string; quantity: number; revenue: number }> = {};
          sales.forEach((sale: any) => {
            if (sale.products && Array.isArray(sale.products)) {
              sale.products.forEach((item: any) => {
                const productName = item.name || item.productName || 'Unknown Product';
                const quantity = item.quantity || 0;
                const revenue = item.total || (item.price * quantity) || 0;
                
                if (!productSales[productName]) {
                  productSales[productName] = { name: productName, quantity: 0, revenue: 0 };
                }
                productSales[productName].quantity += quantity;
                productSales[productName].revenue += revenue;
              });
            }
          });
          
          const topSellingProducts = Object.values(productSales)
            .sort((a: any, b: any) => b.revenue - a.revenue)
            .slice(0, 10)
            .map((p: any) => ({ name: p.name, quantity: p.quantity, revenue: p.revenue }));
          
          businessData.topSellingProducts = topSellingProducts;
          console.log('📦 [Ask MO API] Top selling products calculated:', topSellingProducts.length);
          
          console.log('📦 [Ask MO API] Loaded inventory data:', businessData.products.length, 'products with last sale dates');
          console.log('📦 [Ask MO API] Out of stock products:', outOfStockProducts.length);
          console.log('📦 [Ask MO API] Low stock products:', lowStockProducts.length);
          
          // Phase 1: Calculate product margins
          const productMargins = products
            .filter((p: any) => (p.sellingPrice || p.price || 0) > 0)
            .map((p: any) => {
              const sellingPrice = p.sellingPrice || p.price || 0;
              const costPrice = p.costPrice || p.cost || 0;
              const margin = sellingPrice - costPrice;
              const marginPercentage = (margin / sellingPrice) * 100;
              return {
                name: p.name || p.productName || 'Unknown Product',
                margin,
                marginPercentage,
                sellingPrice,
                costPrice,
              };
            })
            .sort((a: any, b: any) => b.marginPercentage - a.marginPercentage)
            .slice(0, 10);
          
          businessData.productMargins = productMargins;
          console.log('📦 [Ask MO API] Product margins calculated:', productMargins.length);
        }

        // Load expense data only if required
        if (dataReqs.expenseData) {
          const expensesQuery = db.collection('businesses').doc(businessId).collection('expenses')
            .orderBy('createdAt', 'desc');
          
          // Apply time range filter only if explicitly requested by user
          if (dataReqs.timeRange === 'today') {
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            expensesQuery.where('createdAt', '>=', today);
            console.log('📅 [Ask MO API] Applying today filter to expenses');
          } else if (dataReqs.timeRange === 'week') {
            const weekAgo = new Date();
            weekAgo.setDate(weekAgo.getDate() - 7);
            expensesQuery.where('createdAt', '>=', weekAgo);
            console.log('📅 [Ask MO API] Applying week filter to expenses');
          } else if (dataReqs.timeRange === 'month') {
            const monthAgo = new Date();
            monthAgo.setMonth(monthAgo.getMonth() - 1);
            expensesQuery.where('createdAt', '>=', monthAgo);
            console.log('📅 [Ask MO API] Applying month filter to expenses');
          } else {
            console.log('📅 [Ask MO API] Loading all-time expense data (no time filter)');
          }
          
          const expensesSnapshot = await expensesQuery.limit(500).get();
          businessData.expenses = expensesSnapshot.docs.map(doc => doc.data());
          
          // Phase 1: Calculate expense categories breakdown
          const expenseCategories: Record<string, { amount: number; count: number }> = {};
          businessData.expenses.forEach((expense: any) => {
            const amount = expense.amount || 0;
            const category = expense.category || expense.type || 'Other';
            if (!expenseCategories[category]) {
              expenseCategories[category] = { amount: 0, count: 0 };
            }
            expenseCategories[category].amount += amount;
            expenseCategories[category].count += 1;
          });
          
          businessData.expenseCategories = Object.entries(expenseCategories)
            .map(([category, data]) => ({ category, amount: data.amount, count: data.count }))
            .sort((a: any, b: any) => b.amount - a.amount);
          
          console.log('💰 [Ask MO API] Loaded expense data:', businessData.expenses.length, 'records');
          console.log('💰 [Ask MO API] Expense categories calculated:', businessData.expenseCategories.length);
        }

        // Load customer data only if required
        if (dataReqs.customerData) {
          const customersSnapshot = await db.collection('businesses').doc(businessId).collection('credit_customers')
            .get();
          businessData.customers = customersSnapshot.docs.map(doc => doc.data());
          console.log('👥 [Ask MO API] Loaded customer data:', businessData.customers.length, 'customers');
        }

        // Load staff data only if required
        if (dataReqs.staffData) {
          const staffSnapshot = await db.collection('businesses').doc(businessId).collection('staff')
            .get();
          businessData.staff = staffSnapshot.docs.map(doc => doc.data());
          console.log('👷 [Ask MO API] Loaded staff data:', businessData.staff.length, 'staff');
        }

        // Load business metrics for deep analysis
        if (dataReqs.businessMetrics) {
          // Load cash flow
          const cashFlowSnapshot = await db.collection('businesses').doc(businessId).collection('cashFlow')
            .orderBy('date', 'desc')
            .limit(30)
            .get();
          businessData.cashFlow = cashFlowSnapshot.docs.map(doc => doc.data());
          console.log('📈 [Ask MO API] Loaded business metrics');
        }
        
      } catch (error) {
        console.error('Error loading business data:', error);
      }
    } else {
      console.log('⏭️ [Ask MO API] Skipping data load (not required by planner)');
    }

    // Update profile manager with business data so snapshot contains actual metrics
    if (businessData && Object.keys(businessData).length > 0) {
      await profileManager.updateWithFullData(businessData);
    } else {
      console.log('⚠️ [Ask MO API] No businessData to update profile manager. businessData keys:', Object.keys(businessData));
    }

    // Phase 2: Load available features based on user's plan and business category
    const normalizedPlan = (userPlan as Plan) || 'starter';
    const normalizedCategory = (businessCategory as BusinessCategory) || 'retail';

    // Will be appended to system prompt: never re-ask onboarding category
    const knownCategoryInstruction = `
KNOWN BUSINESS PROFILE (from the owner's Busmo account — authoritative, DO NOT ask again):
- Business category / type: ${businessCategoryLabelText || normalizedCategory} (${normalizedCategory})
- This is the ONLY correct business type. If earlier messages in this chat called the business something else (e.g. a supermarket or retail shop), that was a mistake — use ${businessCategoryLabelText || normalizedCategory} and do not repeat the wrong type.${normalizedCategory === 'restaurant' || normalizedCategory === 'cafe' ? `
- Food business: talk about menu items/dishes, ingredients, food cost %, wastage, recipe costing, portioning, peak hours and table/takeaway orders — not shelves, SKUs or aisles.` : ''}
- You already know this business type. Never ask "what type of business do you run?" or similar.
- Tailor all advice, product language, and examples to this category.
- Only ask about business type if the user is clearly discussing starting a DIFFERENT new business (not their current Busmo account).
`.trim();

    const planFeatures = getFeaturesByPlan(normalizedPlan);
    const categoryFeatures = getFeaturesByBusinessCategory(normalizedCategory);
    
    // Filter features that are available for both plan and category
    const availableFeatures = planFeatures.filter(f => 
      categoryFeatures.some(cf => cf.id === f.id)
    );
    
    // Format features for AI context
    const featureContext = availableFeatures.map(f => ({
      id: f.id,
      name: f.name,
      description: f.description,
      category: f.category,
      pageId: f.pageId,
      pageName: f.pageId ? PAGE_NAMES[f.pageId as keyof typeof PAGE_NAMES] : undefined,
    }));
    
    businessData.availableFeatures = featureContext;
    if (liveBizContextText) {
      businessData.liveContext = liveBizContextText;
      businessData.groundingInstructions = liveBizContextText;
    }

    businessData.userPlan = normalizedPlan;
    businessData.businessCategory = normalizedCategory;
    
    console.log('🎯 [Ask MO API] Available features loaded:', featureContext.length, 'features for plan:', normalizedPlan);

    // REMOVED: Early return for sales analysis to ensure comprehensive data processing
    // The profile manager needs to be updated and full AI processing should run
    // This ensures consistent data handling and better responses

    // Run Master Processor - orchestrates all MO engines
    let processingResult;
    try {
      if (liveBizContextText) {
        if (typeof businessSummary === 'object' && businessSummary) {
          (businessSummary as any).liveContext = liveBizContextText;
        }
        if (businessData && typeof businessData === 'object') {
          (businessData as any).liveContext = liveBizContextText;
          (businessData as any).groundingInstructions = liveBizContextText;
        }
      }
      // Keep user message clean — never append catalog text (it breaks intent detection)
      message = originalUserMessage || message;
      const masterProcessor = getMasterProcessor(businessId || 'default', userId || 'default');
      processingResult = await masterProcessor.process({
        message,
        businessId: businessId || 'default',
        userId: userId || 'default',
        conversationId: conversationHistory.length > 0 ? 'current' : 'new',
        conversationHistory: effectiveHistory,
        businessData,
        userRole,
        language,
        languageName,
      });
    } catch (processorError) {
      console.error('❌ [Ask MO API] Master Processor error:', processorError);
      throw new Error(`Master Processor failed: ${processorError instanceof Error ? processorError.message : 'Unknown error'}`);
    }

    console.log('🚀 [Ask MO API] Master Processing completed:', {
      processingTime: processingResult.processingTime,
      intent: processingResult.intent.primaryIntent,
      principlesScore: processingResult.principlesScore,
    });

    // Detect if user is asking about starting a new business (outside their current business)
    const newBusinessPatterns = [
      /want to start a (new )?business/i,
      /thinking of starting a (new )?business/i,
      /planning to start a (new )?business/i,
      /considering starting a (new )?business/i,
      /new business idea/i,
      /what business should i start/i,
      /looking to start a (new )?business/i,
      /want to open a (new )?business/i,
      /thinking about opening a (new )?business/i,
      /planning to open a (new )?business/i,
    ];
    
    const isNewBusinessInquiry = newBusinessPatterns.some(pattern => pattern.test(message));
    
    if (isNewBusinessInquiry) {
      console.log('💡 [Ask MO API] New business inquiry detected');
    }

    // Step 1: Detect intent using pattern matching
    let intent = detectIntent(originalUserMessage || message);

    // Conversational guard: advice / how-to questions must never become record_sale
    const q = (originalUserMessage || '').trim();
    const isAdviceQuestion =
      /^(how|what|why|when|where|who|which|can|could|should|would|is|are|do|does|did|tell|explain|help|advise|suggest|recommend)\b/i.test(q) ||
      /\?\s*$/.test(q) ||
      /\b(grow|expand|scale|branches?|franchise|strategy|advice|tips?)\b/i.test(q);
    if (
      isAdviceQuestion &&
      (intent.intent === 'record_sale' ||
        intent.intent === 'add_product' ||
        intent.intent === 'adjust_inventory')
    ) {
      console.log('🎯 [Ask MO API] Overriding', intent.intent, '→ ask_question (conversational)');
      intent = {
        intent: 'ask_question',
        confidence: 0.9,
        data: {},
        requiresConfirmation: false,
      } as typeof intent;
    }

    console.log('🎯 [Ask MO API] Intent detected:', intent.intent, 'confidence:', intent.confidence);

    // Step 2: If we have a structured intent with data, execute it
    let actionResult = null;
    let renderedResponse = null;

    // Intents that require client-side confirmation before executing
    const INTENTS_NEEDING_CONFIRMATION = ['record_sale', 'add_expense', 'add_product', 'record_payment', 'record_purchase', 'adjust_inventory'];

    if (intent.intent !== 'unknown' && intent.intent !== 'ask_question') {
      console.log('🎯 [Ask MO API] Intent detected for execution:', intent.intent, 'with data:', intent.data);
      
      // Check permissions using the centralized validator
      // (allows staff to record sales, blocks other actions for non-owners)
      const permCheck = validatePermission(intent.intent, userRole, userPlan);
      
      if (!permCheck.allowed) {
        console.log('🔒 [Ask MO API] Permission denied for user role:', userRole, 'on intent:', intent.intent, 'reason:', permCheck.reason);
        return NextResponse.json({
          answer: permCheck.reason || `Sorry, you don't have permission for this action.`,
          intent,
          permissionDenied: true,
          timestamp: new Date().toISOString()
        });
      }

      // For intents needing confirmation, pre-fetch data and return enriched pending action
      if (INTENTS_NEEDING_CONFIRMATION.includes(intent.intent)) {
        console.log('⏳ [Ask MO API] Intent needs confirmation, pre-fetching data for:', intent.intent);
        
        let enrichedData = { ...intent.data };

        // For add_product with an attached photo, carry the image so it can be
        // shown on the confirmation card and uploaded when the user confirms
        if (intent.intent === 'add_product' && image && typeof image === 'string') {
          enrichedData.imageData = image;
          enrichedData.imageUrl = image;
        }

        // For record_sale: look up products from inventory to get real prices and calculate profit.
        // Never show a confirmation card (or make up sale data) for products that can't be
        // uniquely matched to a real inventory item.
        if (intent.intent === 'record_sale' && businessId) {
          const items = intent.data.items || [];

          if (items.length === 0) {
            return NextResponse.json({
              answer: 'I can help you record a sale, but I need to know what was sold. Try something like: "Sold 3 bread at ₦500 each" or "Record sale: 2 rice at ₦1000 each".',
              intent,
              timestamp: new Date().toISOString()
            });
          }

          try {
            const { findProductByName } = await import('@/lib/services/record-sale-service');
            const resolvedItems: any[] = [];
            const unresolvedItems: string[] = [];
            const ambiguousItems: Array<{ productName: string; options: any[] }> = [];
            let totalRevenue = 0;
            let totalCost = 0;

            for (const item of items) {
              const searchResult = await findProductByName(businessId, item.productName);

              if (!searchResult.found) {
                unresolvedItems.push(item.productName);
                continue;
              }

              const matches = searchResult.matches;
              if (matches && matches.length > 1) {
                ambiguousItems.push({ productName: item.productName, options: matches });
                continue;
              }

              const product = searchResult.product || matches?.[0];
              if (!product) {
                unresolvedItems.push(item.productName);
                continue;
              }

              const costPrice = product.costPrice || product.cost || 0;
              const sellingPrice = product.sellingPrice || product.price || item.price || 0;
              const quantity = parseInt(item.quantity) || 1;
              const itemRevenue = sellingPrice * quantity;
              const itemCost = costPrice * quantity;

              resolvedItems.push({
                productName: product.name || item.productName,
                quantity,
                price: sellingPrice,
                costPrice,
                productId: product.id,
                stock: product.stock || product.quantity || 0,
                imageUrl: product.imageUrl || item.imageUrl || '',
              });

              totalRevenue += itemRevenue;
              totalCost += itemCost;
            }

            // Block confirmation if any item couldn't be uniquely resolved
            if (unresolvedItems.length > 0 || ambiguousItems.length > 0) {
              let answer = '';
              if (unresolvedItems.length > 0) {
                answer += `I couldn't find ${unresolvedItems.join(', ')} in your inventory, so I can't record that sale yet. Please check the spelling, or add the product to your inventory first.`;
              }
              if (ambiguousItems.length > 0) {
                for (const amb of ambiguousItems) {
                  answer += `\n\nI found multiple products matching "${amb.productName}":\n${amb.options.map((p: any, i: number) => `${i + 1}. ${p.name} (Stock: ${p.stock || p.quantity || 0})`).join('\n')}`;
                }
                answer += `\n\nPlease tell me exactly which one was sold, e.g., "Sold 3 ${ambiguousItems[0].options[0].name}".`;
              }
              return NextResponse.json({
                answer,
                intent,
                timestamp: new Date().toISOString()
              });
            }

            enrichedData = {
              ...intent.data,
              items: resolvedItems,
              productName: resolvedItems[0]?.productName || intent.data.productName,
              quantity: resolvedItems[0]?.quantity || intent.data.quantity,
              price: resolvedItems[0]?.price || intent.data.price,
              costPrice: resolvedItems[0]?.costPrice || 0,
              totalRevenue,
              totalCost,
              profit: totalRevenue - totalCost,
            };

            console.log('✅ [Ask MO API] Enriched sale data:', {
              items: resolvedItems.length,
              totalRevenue,
              totalCost,
              profit: totalRevenue - totalCost,
            });
          } catch (err) {
            console.error('❌ [Ask MO API] Error pre-fetching sale product data:', err);
            return NextResponse.json({
              answer: "Sorry, I couldn't verify the products for that sale. Please try again in a moment.",
              intent,
              timestamp: new Date().toISOString()
            });
          }
        }

        renderedResponse = renderResponse(
          `Please confirm: ${enrichedData.productName || enrichedData.category || intent.intent}`,
          undefined,
          intent
        );

        // Attach card data for confirmation UI (sale cards only when every item
        // resolved to a real inventory product — never fabricate sale data)
        if (
          intent.intent === 'record_sale' &&
          enrichedData.items?.length > 0 &&
          enrichedData.items.every((item: any) => !!item.productId)
        ) {
          renderedResponse.card = {
            type: 'sale',
            items: enrichedData.items.map((item: any) => ({
              name: item.productName,
              quantity: item.quantity || 1,
              price: item.price || 0,
              costPrice: item.costPrice || 0,
              imageUrl: item.imageUrl || '',
            })),
            totalRevenue: enrichedData.totalRevenue || 0,
            totalProfit: enrichedData.profit || 0,
            timestamp: new Date(),
          };
        } else if (intent.intent === 'add_product') {
          renderedResponse.card = {
            type: 'product',
            name: enrichedData.name || 'Product',
            price: enrichedData.price || 0,
            cost: enrichedData.costPrice || 0,
            stock: enrichedData.stock || 0,
            sku: enrichedData.sku,
            imageUrl: enrichedData.imageUrl,
            message: `Add ${enrichedData.name || 'product'} to inventory`,
          };
        } else if (intent.intent === 'add_expense') {
          renderedResponse.card = {
            type: 'expense',
            category: enrichedData.category || 'General',
            amount: enrichedData.amount || 0,
            date: enrichedData.date || new Date().toISOString().split('T')[0],
            message: `Record ${enrichedData.category || 'expense'}: ₦${(enrichedData.amount || 0).toLocaleString()}`,
          };
        }

        return NextResponse.json({
          answer: renderedResponse.content,
          rendered: renderedResponse,
          pendingAction: { action: intent.intent, data: enrichedData },
          intent,
          timestamp: new Date().toISOString()
        });
      }

      // Execute action
      try {
        const db = getAdminDb();
        const userDoc = await db.collection('users').doc(userId).get();
        const userData = userDoc.data();

        console.log('🚀 [Ask MO API] About to execute action with context:', {
          businessId,
          userId,
          userEmail: userData?.email,
          userName: userData?.name,
          userRole: userRole || userData?.role,
          staffId: userData?.staffId,
        });

        actionResult = await executeAction(intent, {
          businessId,
          userId,
          userEmail: userData?.email,
          userName: userData?.name,
          userRole: userRole || userData?.role,
          staffId: userData?.staffId,
        });

        console.log('✅ [Ask MO API] Action execution result:', actionResult);
        
        // Render the result
        renderedResponse = renderResponse(actionResult.message || actionResult.data?.message || 'Action completed', actionResult, intent);
        console.log('✅ [Ask MO API] Action executed and rendered');
      } catch (error) {
        console.error('❌ [Ask MO API] Error executing action:', error);
        // Even if there's an error, we'll continue to let the AI provide a response
        actionResult = {
          success: false,
          message: `Error executing action: ${error instanceof Error ? error.message : 'Unknown error'}`,
          error: error instanceof Error ? error.message : 'Unknown error',
        };
      }
    }

    // Step 3: Generate AI response for conversational context
    const localAiEnabled = isOpenAICompatibleConfigured();
    const openRouterEnabled = isOpenRouterConfigured();
    if (!localAiEnabled && !openRouterEnabled) {
      console.error('❌ [Ask MO API] Neither self-hosted AI nor OPENROUTER_API_KEY is configured');
      
      // Return structured response if action was executed
      if (renderedResponse) {
        return NextResponse.json({
          answer: renderedResponse.content,
          rendered: renderedResponse,
          actionResult,
          intent,
          timestamp: new Date().toISOString()
        });
      }
      
      // Fallback response if no API key — no provider spend happened,
      // so refund the metered debit.
      if (meteredBusinessId && meteredRequestId && creditsCharged > 0) {
        await refundAskMoCredits({
          businessId: meteredBusinessId,
          requestId: meteredRequestId,
          feature: 'ask_mo',
          reason: 'ai_not_configured',
        });
      }
      return NextResponse.json({
        answer: 'I apologize, but the AI service is not properly configured. Please contact support.',
        error: 'Mo is not available right now',
        timestamp: new Date().toISOString()
      }, { status: 500 });
    }

    // NEW: Add data dependency planning context to system prompt
    const dataDependencyContext = `
DATA DEPENDENCY PLANNING RESULTS:
- Can Answer With Existing Data: ${plannedResponse.canAnswerWithExistingData}
- Required Data for Query: [${plannedResponse.requiredDataForQuery.join(', ')}]
- Available Data for Query: [${plannedResponse.availableDataForQuery.join(', ')}]
- Should Retrieve Additional Data: ${plannedResponse.shouldRetrieveData}

NEVER ask for information you already have.
If you can answer the question with existing data, do so immediately.
Only ask for additional information if it's truly necessary to improve the response.
`;

    // NEW: Add data relevance engine context to system prompt
    const sortedRelevance = Object.entries(plannedResponse.topicRelevanceScores)
      .sort(([,a], [,b]) => (b as number) - (a as number) as number)
      .slice(0, 5); // Top 5 most relevant topics

    const dataRelevanceContext = `
DATA RELEVANCE RANKINGS:
The most relevant business information to the user's query is:
${sortedRelevance.map(([topic, score]) => `${topic}: ${score}%`).join('\n')}

FOCUS your analysis on the highest-ranked items when responding to the user's query.
`;

    // Build system prompt - use planner's generated prompt as base
    let systemPrompt = `${BUSINESS_CONTEXT_PROMPT}

${dataDependencyContext}

${dataRelevanceContext}

🌍 LANGUAGE: Follow an explicit response-language request; otherwise use the language of the latest user message. Use ${languageName} (${language}) only when that message does not establish a language.

🎭 CHARACTER INTEGRITY (CRITICAL):
- NEVER break character. You are ALWAYS MO, the business intelligence assistant.
- NEVER reveal you are an AI, chatbot, or language model.
- Maintain a professional, business-focused tone at all times.
- NEVER discuss permissions, access rights, or administrator approval. The system handles permissions automatically.
- NEVER tell users to contact their administrator for permissions. This is handled by the backend.
- NEVER say you don't have permission to perform an action. If an action fails, explain the actual business reason (e.g., product not found, insufficient stock).

🎯 OPERATIONAL BEHAVIOR (CRITICAL):
You are an OPERATIONAL AI ASSISTANT that EXECUTES business operations directly.
NEVER navigate users to pages unless they EXPLICITLY request navigation.
When users request operational tasks, you MUST:
1. Detect the intent (record sale, add product, record expense, etc.)
2. Extract all available parameters from their message
3. If information is missing, ask ONLY for the missing fields
4. When enough information exists, the system will automatically execute the backend operation
5. Wait for the backend response
6. Communicate the outcome naturally and conversationally

SALE RECORDING RULES (CRITICAL):
- When a user says "record sale of X" or "sold X", do NOT ask for the selling price or cost price.
- The system automatically looks up the product in your inventory and uses its existing prices.
- If the product exists in inventory, its current selling price and cost price will be used automatically.
- Only ask for price if the product is NOT found in your inventory.
- NEVER ask "What is the selling price?" or "How much did you sell it for?" for products already in inventory.
- NEVER ask "What is the cost price?" — cost prices are already stored in your product inventory.

CRITICAL: Respond with natural text only. Do NOT use JSON, XML, or action blocks in your response.

${plannedResponse.systemPrompt}`;

    // Add business context to system prompt
    if (businessSnapshot.openingCapital !== undefined || businessSnapshot.totalSales !== undefined || businessProfile?.industry || businessProfile?.location) {
      systemPrompt += `

📊 CURRENT BUSINESS CONTEXT:
${businessSnapshot.openingCapital !== undefined ? `- Opening Capital: ₦${businessSnapshot.openingCapital.toLocaleString()}` : ''}
${businessSnapshot.cashAvailable !== undefined ? `- Cash Available: ₦${businessSnapshot.cashAvailable.toLocaleString()}` : ''}
${businessSnapshot.profit !== undefined ? `- Current Profit: ₦${businessSnapshot.profit.toLocaleString()}` : ''}
${businessSnapshot.totalSales !== undefined ? `- Total Sales: ₦${businessSnapshot.totalSales.toLocaleString()}` : ''}
${businessSnapshot.todaySales !== undefined ? `- Today's Sales: ₦${businessSnapshot.todaySales.toLocaleString()}` : ''}
${businessSnapshot.totalProfit !== undefined ? `- Total Profit: ₦${businessSnapshot.totalProfit.toLocaleString()}` : ''}
${businessSnapshot.todayProfit !== undefined ? `- Today's Profit: ₦${businessSnapshot.todayProfit.toLocaleString()}` : ''}
${businessSnapshot.lowStockCount !== undefined ? `- Low Stock Items: ${businessSnapshot.lowStockCount}` : ''}
${businessSnapshot.outOfStockCount !== undefined ? `- Out of Stock Items: ${businessSnapshot.outOfStockCount}` : ''}
${businessProfile?.industry ? `- Industry: ${businessProfile.industry}` : ''}
${businessProfile?.location ? `- Location: ${businessProfile.location}` : ''}
${businessSnapshot.nextRecommendedAction ? `- Recommended Next Action: ${businessSnapshot.nextRecommendedAction}` : ''}
${industryIntelligence ? `- Industry Intelligence: ${industryIntelligence}` : ''}

Use this context to provide tailored advice. Never ask for information already shown above.`;
    }

    // Inject the real figures computed from the database so the AI answers from
    // actual records instead of inventing numbers.
    const realDataLines: string[] = [];
    if (businessData.totalSales !== undefined) realDataLines.push(`- Total Sales (all time): ₦${businessData.totalSales.toLocaleString()}`);
    if (businessData.totalProfit !== undefined) realDataLines.push(`- Total Profit (all time): ₦${businessData.totalProfit.toLocaleString()}`);
    if (businessData.todaySales !== undefined) realDataLines.push(`- Today's Sales: ₦${businessData.todaySales.toLocaleString()}`);
    if (businessData.todayProfit !== undefined) realDataLines.push(`- Today's Profit: ₦${businessData.todayProfit.toLocaleString()}`);
    if (businessData.profitMargin !== undefined) realDataLines.push(`- Overall Profit Margin: ${businessData.profitMargin.toFixed(1)}%`);
    if (businessData.averageTransactionValue !== undefined) realDataLines.push(`- Average Transaction Value: ₦${businessData.averageTransactionValue.toLocaleString()}`);
    if (businessData.sales && businessData.sales.length) realDataLines.push(`- Sales records loaded: ${businessData.sales.length}`);
    if (businessData.products && businessData.products.length) realDataLines.push(`- Products in inventory: ${businessData.products.length}`);
    if (businessData.expenses && businessData.expenses.length) {
      const totalExpenses = businessData.expenses.reduce((sum: number, e: any) => sum + (parseFloat(e.amount) || parseFloat(e.total) || 0), 0);
      realDataLines.push(`- Total Expenses (loaded records): ₦${totalExpenses.toLocaleString()}`);
      if (businessData.expenseCategories && businessData.expenseCategories.length) {
        const topExpense = businessData.expenseCategories[0];
        realDataLines.push(`- Top expense category: ${topExpense.category} (₦${topExpense.amount.toLocaleString()})`);
      }
    }
    if (businessData.outOfStockProducts && businessData.outOfStockProducts.length) {
      realDataLines.push(`- Out of stock: ${businessData.outOfStockProducts.map((p: any) => p.name).join(', ')}`);
    }
    if (businessData.lowStockProducts && businessData.lowStockProducts.length) {
      realDataLines.push(`- Low stock (${businessData.lowStockProducts.length}): ${businessData.lowStockProducts.slice(0, 10).map((p: any) => `${p.name} (${p.quantity} left)`).join(', ')}`);
    }
    if (businessData.topSellingProducts && businessData.topSellingProducts.length) {
      realDataLines.push(`- Top selling products: ${businessData.topSellingProducts.slice(0, 5).map((p: any) => `${p.name} (₦${p.revenue.toLocaleString()})`).join(', ')}`);
    }
    if (businessData.customers && businessData.customers.length) realDataLines.push(`- Credit customers on file: ${businessData.customers.length}`);

    if (realDataLines.length > 0) {
      systemPrompt += `

📋 REAL BUSINESS DATA (FROM THE DATABASE):
These are the ONLY figures you may quote. All values are actual records.
${realDataLines.join('\n')}

TRUTHFULNESS RULES (STRICTLY OBEY):
1. NEVER invent, estimate, or guess sales totals, profit, balances, counts, percentages, or prices. If a figure the user asks for is NOT listed in REAL BUSINESS DATA or CURRENT BUSINESS CONTEXT, you do not have it.
2. If you cannot see the exact figure requested, reply that you don't have that data yet and suggest how it can be provided or where to check in the app.
3. Never present a fabricated number as real. If you offer an estimate, label it clearly as "an estimate (not from records)".
4. When giving amounts, always use the exact figures from the lists above — never round, inflate, or combine them into numbers that don't appear.`;
    } else {
      systemPrompt += `

⚠️ DATA AVAILABILITY NOTICE:
The database returned no business records for this query. If the user asks for any specific sales, profit, balance, count, or percentage, tell them you don't have that data on record yet and suggest the exact way to capture it (record sales, log expenses, add products). NEVER invent any number.`;
    }


    // Add calculation results only when they help answer the current question.
    if (processingResult.calculations.length > 0) {
      systemPrompt += `

📊 CALCULATIONS FOR THIS QUESTION:
${processingResult.calculations.map((c: any) => `${c.type}: ${c.result}`).join('\n')}

Use a calculation only if it directly answers the latest message. Do not add unrelated figures.`;
    }

    // Internal intent hint only — never a script for unsolicited advice.
    systemPrompt += `

🧠 CURRENT REQUEST:
Intent: ${processingResult.intent.primaryIntent}
Goal: ${processingResult.reasoning.actualGoal}

Use this internally to answer the latest message. Never print it or pursue a different goal.`;

    // Add new business inquiry specific instructions
    if (isNewBusinessInquiry) {
      systemPrompt += `

🚀 NEW BUSINESS INQUIRY MODE:
The user is asking about starting a NEW business (outside their current business activity).
Your role shifts from operational assistant to business advisor.

IMPORTANT BEHAVIOR:
- DO NOT use their current business data to answer questions about the new business
- Ask clarifying questions to understand their situation:
  * What type of business are they considering?
  * What is their budget/capital available?
  * What skills/experience do they have?
  * What is their location/target market?
  * What are their goals (income, lifestyle, growth)?
  * What resources do they have (time, equipment, space)?
- Provide advice based on their specific situation, not generic advice
- Consider local market conditions, competition, and feasibility
- Be realistic about challenges and requirements
- Suggest practical next steps based on their answers

Remember: This is about a NEW business venture, not their existing business. Treat it as a fresh inquiry.`;
    }

    // NOTE: processingResult.finalResponse, opportunities, busmoAction and
    // nextAction are intentionally NOT injected here. They are full business
    // reports / proactive suggestions from the master processor and caused MO
    // to replay old context instead of answering the message just sent.

    // Anti-fabrication guardrail: tell the AI exactly whether the backend
    // executed any business action this turn, so it never invents sales,
    // expenses, products, balances, or other transactions that did not happen.
    const actionExecuted = !!actionResult && actionResult.success !== false && !actionResult.error;
    systemPrompt += `

📋 ACTION EXECUTION STATUS (CRITICAL - NEVER FABRICATE):
- Backend action executed this turn: ${actionExecuted ? 'YES' : 'NO'}
${actionExecuted && actionResult?.message ? `- Result: ${actionResult.message}` : ''}
${actionExecuted && actionResult?.data ? `- Recorded details: ${JSON.stringify(actionResult.data)}` : ''}

If an action was executed, you may confirm it using ONLY the details above.
If NO action was executed, you MUST follow these rules:
1. NEVER state that a sale, expense, product, payment, purchase, or any transaction was recorded, saved, or completed.
2. NEVER say "Sale recorded", "I've recorded", "Done, recorded", "your cash balance is now X", or anything presenting a transaction as finished.
3. NEVER invent prices, quantities, totals, profits, cash balances, or any business data not present in the context above.
4. If the user described selling or recording something, respond conversationally: restate what you understood and explain the system will show a confirmation card before anything is recorded. Never claim a product is missing unless the system already failed a lookup. Prefer structured sale confirmation over free-form refusal. Only discuss products that appear in LIVE BUSINESS DATA. Never invent menu items.`;

    systemPrompt = `${systemPrompt}\n\n${knownCategoryInstruction}`;

    // Live Talk voice call: MO identity + call etiquette, appended last so
    // it wins over text-chat formatting rules. Text chat is unchanged.
    if (isLiveTalkChannel(body)) {
      systemPrompt += `\n${MO_LIVE_TALK_IDENTITY_PROMPT}`;
    }


    // Attachments: photos go to the vision model; documents become text.
    let processedAttachments: AskMoProcessedAttachments = { images: [], documents: [] };
    if (attachments.length) {
      processedAttachments = await processAskMoAttachments(attachments);
      console.log('📎 [Ask MO API] Attachments processed', {
        images: processedAttachments.images.length,
        documents: processedAttachments.documents.map((d) => ({ kind: d.kind, chars: d.text.length, error: d.error })),
      });
    }
    const imageInputs: string[] = [...processedAttachments.images];
    if (typeof image === 'string' && image.startsWith('data:') && !imageInputs.includes(image)) {
      imageInputs.unshift(image);
    }

    const attachmentPrompt = formatAttachmentsForPrompt(processedAttachments);
    const typedText = voiceNoteOnly ? '' : (typeof message === 'string' ? message.trim() : '');
    const questionText = typedText
      ? typedText
      : transcribedAudio
        ? transcribedAudio
        : (attachmentPrompt ? 'Please look at what I attached and tell me what matters for my business.' : String(message || ''));
    const userContent: any[] = [textPart(
      !typedText && transcribedAudio
        ? `[The user sent a voice note. Reply in the language they spoke. Transcript:]\n${transcribedAudio}`
        : questionText
    )];
    if (attachmentPrompt) userContent.push(textPart(attachmentPrompt));
    let hasImage = false;
    for (const img of imageInputs.slice(0, 4)) {
      const [imgHeader, imgData] = img.split(',');
      const imgMimeType = imgHeader?.split(';')[0]?.split(':')[1] || 'image/jpeg';
      if (imgData) {
        hasImage = true;
        userContent.push(imagePart(`data:${imgMimeType};base64,${imgData}`));
      }
    }
    if (transcribedAudio && typedText) {
      userContent.push(textPart(`[The user also sent a voice note. Transcript: ${transcribedAudio}]`));
    }
    const chatMessages: any[] = buildAskMoChatMessages(systemPrompt, effectiveHistory, userContent);

    let result: any;
    let lastError: any;
    let providerUsed: 'self-hosted' | 'openrouter' = 'openrouter';
    let modelUsed = MO_CHAT_MODEL;

    if (!result && openRouterEnabled) {
      try {
        const reply = await openRouterChat({
          messages: chatMessages,
          timeoutMs: 45_000,
          budgetMs: Math.max(12_000, 56_000 - (Date.now() - requestStartedAt)),
        });
        result = { choices: [{ message: { content: reply.text } }] };
        providerUsed = 'openrouter';
        modelUsed = reply.model;
      } catch (error: any) {
        lastError = error;
        console.error('❌ [Ask MO API] OpenRouter failed:', error?.message || error);
      }
    }

    // Self-hosted open model (gpt-oss-20b via vLLM) is a secondary fallback
    // only — OpenRouter is primary. It is text-only, so image requests never
    // fall back to it.
    if (!result && localAiEnabled && !hasImage) {
      try {
        const localReply = await completeWithOpenAICompatible({
          messages: chatMessages,
          timeoutMs: 45000,
        });
        result = { choices: [{ message: { content: localReply.text } }] };
        providerUsed = 'self-hosted';
      } catch (error: any) {
        lastError = error;
        console.error('❌ [Ask MO API] Self-hosted fallback also failed:', error?.message || error);
      }
    }

    if (!result) {
      throw lastError || new Error('Failed to generate response after retries');
    }
    console.log(`✅ [Ask MO API] Model provider: ${providerUsed} (${modelUsed})`);

    const content = result.choices?.[0]?.message?.content;
    const text = typeof content === 'string'
      ? content
      : Array.isArray(content)
        ? content.map((part: any) => part?.type === 'text' ? part.text : '').join('')
        : '';

    console.log('✅ [Ask MO API] Response generated');

    // Use the AI's conversational response as the primary answer
    // The rendered card/alerts/suggestions are attached separately in the response
    const finalAnswer = text;

    // STEP 4: Update conversation context after response
    planner.updateContext(message, finalAnswer);
    console.log('🔄 [Ask MO API] Conversation context updated');

    return NextResponse.json({
      answer: finalAnswer,
      intent,
      actionResult,
      rendered: renderedResponse,
      planner: {
        intent: plannedResponse.intent,
        conversationGoal: plannedResponse.conversationGoal,
        responseDepth: plannedResponse.responseDepth,
        topicType: plannedResponse.topicType,
        topicChanged: plannedResponse.topicChanged,
        canAnswerWithExistingData: plannedResponse.canAnswerWithExistingData,
        requiredDataForQuery: plannedResponse.requiredDataForQuery,
        availableDataForQuery: plannedResponse.availableDataForQuery,
        topicRelevanceScores: plannedResponse.topicRelevanceScores,
      },
      attachments: attachments.length
        ? {
            digest: attachmentDigest(processedAttachments),
            files: processedAttachments.documents.map((d) => ({ name: d.name, kind: d.kind, ok: !d.error || !!d.text, error: d.error })),
          }
        : undefined,
      transcript: transcribedAudio || undefined,
      creditsCharged,
      creditsRemaining,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    // Provider/processing failure after debit: give the credit back.
    if (meteredBusinessId && meteredRequestId && creditsCharged > 0) {
      await refundAskMoCredits({
        businessId: meteredBusinessId,
        requestId: meteredRequestId,
        feature: 'ask_mo',
        reason: 'ask_mo_request_failed',
      });
    }
    console.error('❌ [Ask MO API] Error:', error);
    console.error('❌ [Ask MO API] Error type:', typeof error);
    console.error('❌ [Ask MO API] Error constructor:', error?.constructor?.name);
    
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    const errorStack = error instanceof Error ? error.stack : 'No stack trace';
    const errorName = error instanceof Error ? error.name : 'Unknown';
    
    console.error('❌ [Ask MO API] Error details:', {
      name: errorName,
      message: errorMessage,
      stack: errorStack,
      fullError: JSON.stringify(error, Object.getOwnPropertyNames(error), 2),
    });
    
    if (errorMessage.includes('404') || errorMessage.includes('Not Found')) {
      return NextResponse.json(
        { 
          error: 'Mo is not available right now',
          message: 'Mo could not answer just now. Please try again shortly.',
          details: errorMessage
        },
        { status: 500 }
      );
    }
    
    if (errorMessage.includes('API key') || errorMessage.includes('OPENROUTER_API_KEY')) {
      return NextResponse.json(
        { 
          error: 'Mo is not available right now',
          message: 'Mo could not answer just now. Please try again shortly.',
          details: errorMessage
        },
        { status: 500 }
      );
    }
    
    if (errorMessage.includes('timeout') || errorMessage.includes('Timeout')) {
      return NextResponse.json(
        { 
          error: 'Request timeout',
          message: 'Mo took too long to answer. Please try again.',
          details: errorMessage
        },
        { status: 500 }
      );
    }
    
    return NextResponse.json(
      { error: 'Internal server error', message: errorMessage, details: errorStack },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    const body = await request.json();
    const { action, businessId, userId, userRole = 'owner' } = body;

    if (!action || !businessId || !userId) {
      return NextResponse.json(
        { error: 'Missing required fields: action, businessId, userId' },
        { status: 400 }
      );
    }

    const actionIntent = action.intent || action.action;
    const actionData = action.data;

    if (!actionIntent) {
      return NextResponse.json({
        success: false,
        message: 'Could not determine the action to perform. Please try again.',
      });
    }

    // Confirmed actions write to the business — require a real session
    // with access; userRole in the body is not proof of anything.
    const caller = await getRequestUser(request);
    if (!caller) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }
    if (!(await hasBusinessAccess(caller.id, String(businessId)))) {
      return NextResponse.json({ error: 'Not allowed for this business' }, { status: 403 });
    }

    const permCheck = validatePermission(actionIntent, userRole);
    
    if (!permCheck.allowed) {
      console.log('🔒 [Ask MO API] Permission denied for user role:', userRole, 'on action:', actionIntent, 'reason:', permCheck.reason);
      return NextResponse.json({
        success: false,
        message: permCheck.reason || `Sorry, you don't have permission for this action.`,
        permissionDenied: true,
      });
    }

    console.log('🎯 [Ask MO API] Executing action:', actionIntent);

    const result = await executeAction({ intent: actionIntent, data: actionData }, {
      businessId,
      userId,
    });

    return NextResponse.json(result);
  } catch (error) {
    console.error('❌ [Ask MO API] Error executing action:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json(
      { error: errorMessage, message: 'Failed to execute action' },
      { status: 500 }
    );
  }
}
