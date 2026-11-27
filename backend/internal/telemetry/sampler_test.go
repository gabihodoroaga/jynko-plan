package telemetry

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"go.opentelemetry.io/contrib/instrumentation/github.com/gin-gonic/gin/otelgin"
	sdktrace "go.opentelemetry.io/otel/sdk/trace"
	"go.opentelemetry.io/otel/sdk/trace/tracetest"
	"go.opentelemetry.io/otel/trace"
)

func TestIsAPIRequest(t *testing.T) {
	tests := []struct {
		path string
		want bool
	}{
		{"/api/v1/projects", true},
		{"/api/v1/projects/p1/items", true},
		{"/mcp", true},
		{"/mcp/sse", true},
		{"/healthz", false},
		{"/metrics", false},
		{"/", false},
		{"/index.html", false},
		{"/main.js", false},
		{"/projects/p1/work-items", false},
		{"/apix", false},
		{"/mcpx", false},
	}
	for _, tt := range tests {
		req := httptest.NewRequest(http.MethodGet, tt.path, nil)
		if got := IsAPIRequest(req); got != tt.want {
			t.Errorf("IsAPIRequest(%q) = %v, want %v", tt.path, got, tt.want)
		}
	}
	if IsAPIRequest(nil) {
		t.Errorf("IsAPIRequest(nil) = true, want false")
	}
}

func TestAPIOnlySamplerRootDecisions(t *testing.T) {
	s := NewAPIOnlySampler(1.0)
	tid := trace.TraceID{1}
	cases := []struct {
		kind trace.SpanKind
		want sdktrace.SamplingDecision
	}{
		{trace.SpanKindServer, sdktrace.RecordAndSample},
		{trace.SpanKindClient, sdktrace.Drop},
		{trace.SpanKindInternal, sdktrace.Drop},
		{trace.SpanKindProducer, sdktrace.Drop},
		{trace.SpanKindConsumer, sdktrace.Drop},
	}
	for _, c := range cases {
		res := s.ShouldSample(sdktrace.SamplingParameters{
			ParentContext: context.Background(),
			TraceID:       tid,
			Name:          "span",
			Kind:          c.kind,
		})
		if res.Decision != c.want {
			t.Errorf("root %v span: decision %v, want %v", c.kind, res.Decision, c.want)
		}
	}
}

func TestAPIOnlySamplerRespectsRatio(t *testing.T) {
	s := NewAPIOnlySampler(0)
	res := s.ShouldSample(sdktrace.SamplingParameters{
		ParentContext: context.Background(),
		TraceID:       trace.TraceID{1},
		Kind:          trace.SpanKindServer,
	})
	if res.Decision != sdktrace.Drop {
		t.Errorf("ratio 0: decision %v, want Drop", res.Decision)
	}
}

// newRecordingProvider returns a TracerProvider using the production sampler and an in-memory recorder.
func newRecordingProvider() (*sdktrace.TracerProvider, *tracetest.SpanRecorder) {
	sr := tracetest.NewSpanRecorder()
	tp := sdktrace.NewTracerProvider(
		sdktrace.WithSampler(NewAPIOnlySampler(1.0)),
		sdktrace.WithSpanProcessor(sr),
	)
	return tp, sr
}

func TestOnlyAPIRequestsProduceTraces(t *testing.T) {
	tp, sr := newRecordingProvider()
	defer func() { _ = tp.Shutdown(context.Background()) }()
	tracer := tp.Tracer("test")

	r := gin.New()
	r.Use(otelgin.Middleware("jynko-test", otelgin.WithGinFilter(ShouldTraceRequest), otelgin.WithTracerProvider(tp)))
	handler := func(c *gin.Context) {
		// Simulates a downstream Firestore/GCS client call made while serving the request.
		_, span := tracer.Start(c.Request.Context(), "firestore.Get", trace.WithSpanKind(trace.SpanKindClient))
		span.End()
		c.String(http.StatusOK, "ok")
	}
	r.GET("/api/v1/projects", handler)
	r.POST("/mcp", handler)
	r.GET("/healthz", handler)
	r.NoRoute(handler) // static SPA fallback and unmatched API paths

	for _, path := range []string{"/healthz", "/index.html", "/main.js", "/projects/p1/work-items", "/api/v1/unknown", "/mcp/unknown"} {
		r.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, path, nil))
	}
	if n := len(sr.Ended()); n != 0 {
		t.Fatalf("expected no spans for non-API requests, got %d (%v)", n, spanNames(sr.Ended()))
	}

	r.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/api/v1/projects", nil))
	spans := sr.Ended()
	if len(spans) != 2 {
		t.Fatalf("expected server span + child client span for API request, got %d (%v)", len(spans), spanNames(spans))
	}
	var server, client sdktrace.ReadOnlySpan
	for _, s := range spans {
		switch s.SpanKind() {
		case trace.SpanKindServer:
			server = s
		case trace.SpanKindClient:
			client = s
		}
	}
	if server == nil || client == nil {
		t.Fatalf("expected one server and one client span, got %v", spanNames(spans))
	}
	if client.Parent().SpanID() != server.SpanContext().SpanID() || client.SpanContext().TraceID() != server.SpanContext().TraceID() {
		t.Errorf("client span is not a child of the API server span")
	}
	if server.Name() != "GET /api/v1/projects" {
		t.Errorf("server span name = %q, want route-based name", server.Name())
	}

	r.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodPost, "/mcp", nil))
	if n := len(sr.Ended()); n != 4 {
		t.Fatalf("expected POST /mcp to add server + child span (4 total), got %d (%v)", n, spanNames(sr.Ended()))
	}
	for _, s := range sr.Ended() {
		if s.Name() == "GET" || s.Name() == "POST" {
			t.Errorf("unexpected generic method-only span %q", s.Name())
		}
	}
}

func TestBackgroundSpansAreNotExported(t *testing.T) {
	tp, sr := newRecordingProvider()
	defer func() { _ = tp.Shutdown(context.Background()) }()
	tracer := tp.Tracer("test")

	// Root spans outside any API request, e.g. exporter RPCs or background Firestore calls.
	for _, name := range []string{
		"google.devtools.cloudtrace.v2.TraceService/BatchWriteSpans",
		"google.monitoring.v3.MetricService/CreateTimeSeries",
		"google.monitoring.v3.MetricService/GetMetricDescriptor",
		"google.firestore.v1.Firestore/RunQuery",
		"google.firestore.v1.Firestore/Commit",
		"GET", // otelhttp client span (e.g. GCS) outside a request
	} {
		ctx, span := tracer.Start(context.Background(), name, trace.WithSpanKind(trace.SpanKindClient))
		_, child := tracer.Start(ctx, name+"/child")
		child.End()
		span.End()
	}
	// Firestore library spans (cloud.google.com/go/firestore.*) are internal spans wrapping the gRPC calls.
	for _, name := range []string{
		"cloud.google.com/go/firestore.Client.Commit",
		"cloud.google.com/go/firestore.Client.RunTransaction",
		"cloud.google.com/go/firestore.DocumentRef.Get",
	} {
		ctx, span := tracer.Start(context.Background(), name)
		_, rpc := tracer.Start(ctx, "google.firestore.v1.Firestore/Commit", trace.WithSpanKind(trace.SpanKindClient))
		rpc.End()
		span.End()
	}

	if n := len(sr.Ended()); n != 0 {
		t.Fatalf("expected no exported spans for non-API work, got %d (%v)", n, spanNames(sr.Ended()))
	}
}

func spanNames(spans []sdktrace.ReadOnlySpan) []string {
	names := make([]string, 0, len(spans))
	for _, s := range spans {
		names = append(names, s.Name())
	}
	return names
}
