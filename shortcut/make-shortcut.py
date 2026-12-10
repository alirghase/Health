import plistlib, uuid, sys
U=lambda: str(uuid.uuid4()).upper()
OBJ="￼"
URL="https://ruyopifsnvlkmzqbxnsi.supabase.co/rest/v1/rpc/health_sync"
ANON="sb_publishable_rln4Pp0UOjU9OeCU2NRcYQ_DWooeqc7"  # public by design; gitleaks:allow

def txt(s): return {"Value":{"string":s},"WFSerializationType":"WFTextTokenString"}
def tok(parts):
    s="";att={}
    for p in parts:
        if isinstance(p,str): s+=p
        else: att["{%d, 1}"%len(s)]=p; s+=OBJ
    return {"Value":{"string":s,"attachmentsByRange":att},"WFSerializationType":"WFTextTokenString"}
def out(uid,name): return {"Type":"ActionOutput","OutputUUID":uid,"OutputName":name}
def item(prop,fmt=None):
    a=[{"Type":"WFPropertyVariableAggrandizement","PropertyName":prop}]
    if fmt: a.append({"Type":"WFDateFormatVariableAggrandizement","WFDateFormatStyle":"Custom","WFDateFormat":fmt})
    return {"Type":"Variable","VariableName":"Repeat Item","Aggrandizements":a}
def act(i,p): return {"WFWorkflowActionIdentifier":i,"WFWorkflowActionParameters":p}

def find(typ,uid,group=None):
    p={"UUID":uid,
       "WFContentItemFilter":{"Value":{"WFActionParameterFilterPrefix":1,"WFContentPredicateBoundedDate":False,
          "WFActionParameterFilterTemplates":[
            {"Operator":4,"Property":"Type","Removable":False,
             "Values":{"Enumeration":{"Value":typ,"WFSerializationType":"WFStringSubstitutableState"}}},
            {"Operator":1001,"Property":"Start Date","Removable":True,"Values":{"Number":"7","Unit":16}}]},
          "WFSerializationType":"WFContentPredicateTableTemplate"},
       "WFContentItemSortProperty":"Start Date","WFContentItemSortOrder":"Oldest First"}
    if group: p["WFHKSampleFilteringGroupBy"]=group; p["WFHKSampleFilteringFillMissing"]=False
    return act("is.workflow.actions.filter.health.quantity",p)

def loop(src_uid,src_name,parts):
    g=U(); end=U()
    return end,[act("is.workflow.actions.repeat.each",{"GroupingIdentifier":g,"WFControlFlowMode":0,
                    "WFInput":{"Value":out(src_uid,src_name),"WFSerializationType":"WFTextTokenAttachment"}}),
               act("is.workflow.actions.gettext",{"UUID":U(),"WFTextActionText":tok(parts)}),
               act("is.workflow.actions.repeat.each",{"GroupingIdentifier":g,"WFControlFlowMode":2,"UUID":end})]

key=U(); a=[act("is.workflow.actions.gettext",{"UUID":key,"WFTextActionText":"PASTE-YOUR-SYNC-KEY"})]
D="yyyy-MM-dd"
def daily(typ, with_unit):
    """Find one Health type for the last 7 days, grouped by day, and turn it into 'date=value unit' lines."""
    f=U(); a.append(find(typ,f,"Day"))
    parts=[item("Start Date",D),"=",item("Value")]+([" ",item("Unit")] if with_unit else [])
    end,l=loop(f,"Health Samples",parts); a.extend(l); return end

def field(k,v): return {"WFItemType":0,"WFKey":txt(k),"WFValue":v}
def dic(items): return {"Value":{"WFDictionaryFieldValueItems":items},"WFSerializationType":"WFDictionaryFieldValue"}
def post(fields):
    u=U()
    a.append(act("is.workflow.actions.downloadurl",{"UUID":u,"WFURL":URL,"WFHTTPMethod":"POST","ShowHeaders":True,
      "WFHTTPHeaders":dic([field("apikey",txt(ANON))]),"WFHTTPBodyType":"JSON",
      "WFJSONValues":dic([field("key",tok([out(key,"Text")]))]+[field(k,tok([out(e,"Repeat Results")])) for k,e in fields])}))
    return u

# 1) What every iPhone records on its own. Sent first, so the rest can never stop it.
core=[("steps",daily("Steps",False)),("distance",daily("Walking + Running Distance",True)),
      ("flights",daily("Flights Climbed",False)),("energy",daily("Active Energy",True))]
first=post(core)
a.append(act("is.workflow.actions.notification",{"WFNotificationActionTitle":"Send to Lab",
  "WFNotificationActionBody":tok([out(first,"Contents of URL")]),"WFNotificationActionSound":False}))
# 2) Walking speed (iPhone in a pocket). Shortcuts stops with "No Samples Found" when a type has no data
# at all, so it goes on its own, last, after everything else is safely sent.
post([("speed",daily("Walking Speed",True))])

wf={"WFWorkflowClientVersion":"2302.0.4","WFWorkflowMinimumClientVersion":900,"WFWorkflowMinimumClientVersionString":"900",
    "WFWorkflowIcon":{"WFWorkflowIconStartColor":4282601983,"WFWorkflowIconGlyphNumber":59511},
    "WFWorkflowTypes":[],"WFWorkflowInputContentItemClasses":[],"WFWorkflowOutputContentItemClasses":[],
    "WFWorkflowHasShortcutInputVariables":False,"WFWorkflowHasOutputFallback":False,
    "WFWorkflowImportQuestions":[{"ActionIndex":0,"Category":"Parameter","ParameterKey":"WFTextActionText",
        "Text":"Paste your sync key (Lab tab, Copy key)","DefaultValue":""}],
    "WFWorkflowActions":a}
plistlib.dump(wf,open(sys.argv[1],"wb"),fmt=plistlib.FMT_BINARY)
print(len(a),"actions")
