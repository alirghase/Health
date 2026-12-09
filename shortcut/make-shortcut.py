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
s=U(); a.append(find("Steps",s,"Day"))
steps,l=loop(s,"Health Samples",[item("Start Date","yyyy-MM-dd"),"=",item("Value")]); a+=l
z=U(); a.append(find("Sleep Analysis",z))
T="yyyy-MM-dd'T'HH:mm"
sleep,l=loop(z,"Health Samples",[item("Start Date",T),"|",item("End Date",T),"|",item("Value")]); a+=l
w=U(); a.append(find("Weight",w))
weight,l=loop(w,"Health Samples",[item("Start Date","yyyy-MM-dd"),"=",item("Value")," ",item("Unit")]); a+=l

def field(k,v): return {"WFItemType":0,"WFKey":txt(k),"WFValue":v}
def dic(items): return {"Value":{"WFDictionaryFieldValueItems":items},"WFSerializationType":"WFDictionaryFieldValue"}
post=U()
a.append(act("is.workflow.actions.downloadurl",{"UUID":post,"WFURL":URL,"WFHTTPMethod":"POST","ShowHeaders":True,
  "WFHTTPHeaders":dic([field("apikey",txt(ANON))]),"WFHTTPBodyType":"JSON",
  "WFJSONValues":dic([field("key",tok([out(key,"Text")])),field("steps",tok([out(steps,"Repeat Results")])),
                      field("sleep",tok([out(sleep,"Repeat Results")])),field("weight",tok([out(weight,"Repeat Results")]))])}))
a.append(act("is.workflow.actions.notification",{"WFNotificationActionTitle":"Send to Lab",
  "WFNotificationActionBody":tok([out(post,"Contents of URL")]),"WFNotificationActionSound":False}))

wf={"WFWorkflowClientVersion":"2302.0.4","WFWorkflowMinimumClientVersion":900,"WFWorkflowMinimumClientVersionString":"900",
    "WFWorkflowIcon":{"WFWorkflowIconStartColor":4282601983,"WFWorkflowIconGlyphNumber":59511},
    "WFWorkflowTypes":[],"WFWorkflowInputContentItemClasses":[],"WFWorkflowOutputContentItemClasses":[],
    "WFWorkflowHasShortcutInputVariables":False,"WFWorkflowHasOutputFallback":False,
    "WFWorkflowImportQuestions":[{"ActionIndex":0,"Category":"Parameter","ParameterKey":"WFTextActionText",
        "Text":"Paste your sync key (Lab tab, Copy key)","DefaultValue":""}],
    "WFWorkflowActions":a}
plistlib.dump(wf,open(sys.argv[1],"wb"),fmt=plistlib.FMT_BINARY)
print(len(a),"actions")
